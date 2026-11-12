import {
  Inject,
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import { DEFAULT_JOB_OPTIONS, DOMAIN_RULES, JOB_NAMES, QUEUE_NAMES } from '@digimart/shared';
import { checkDomainDns, type DomainDnsResult } from '@digimart/shared/server';
import { type Job, Queue, UnrecoverableError, Worker } from 'bullmq';
import { reportJobFailure } from '../common/report-failure';
import { ENV, type WorkerEnv } from '../config/env';
import { NotificationDispatcher } from '../notifications/dispatcher';
import { PrismaService } from '../prisma/prisma.service';
import { RedisConnection } from '../redis/redis-connection';

const SCHEDULER_ID = 'verify-domains';
const HOUR_MS = 3_600_000;
const BATCH = 200;

/** Must match the key the API caches host resolutions under (SitesService). */
const cacheKey = (host: string) => `site:host:v1:${host}`;

export interface DomainRunReport {
  checked: number;
  verified: number;
  errors: number;
}

type DnsCheck = (input: {
  domain: string;
  token: string;
  target: string;
}) => Promise<DomainDnsResult>;

/**
 * Custom-domain verification (ADR-0019). Every few minutes, looks at domains a seller connected
 * in the last 72 hours that are not verified yet and checks their TXT record. A verified domain
 * becomes the site's address, the cached host resolutions are dropped so it takes effect at once,
 * and the seller is told. After 72 hours the seller can still press "Check now" in the editor.
 */
@Injectable()
export class DomainsProcessor implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(DomainsProcessor.name);
  private worker?: Worker;
  private queue?: Queue;

  constructor(
    @Inject(ENV) private readonly env: WorkerEnv,
    private readonly redis: RedisConnection,
    private readonly prisma: PrismaService,
    private readonly dispatcher: NotificationDispatcher,
  ) {}

  onModuleInit(): void {
    this.queue = new Queue(QUEUE_NAMES.SITES, {
      connection: this.redis.client,
      defaultJobOptions: DEFAULT_JOB_OPTIONS,
    });
    this.worker = new Worker(
      QUEUE_NAMES.SITES,
      async (job: Job) => {
        if (job.name !== JOB_NAMES.SITES_VERIFY_DOMAINS) {
          throw new UnrecoverableError(`Unknown job "${job.name}"`);
        }
        return this.run(new Date());
      },
      { connection: this.redis.client, concurrency: 1 },
    );
    this.worker.on('failed', (job, error) =>
      this.logger.error(
        { jobId: job?.id, name: job?.name, err: error.message },
        'Sites job failed',
      ),
    );
    this.worker.on('failed', (job, error) => reportJobFailure(QUEUE_NAMES.SITES, job, error));
    this.worker.on('error', (error) => this.logger.warn(`Sites worker error: ${error.message}`));
    void this.queue
      .upsertJobScheduler(
        SCHEDULER_ID,
        { pattern: this.env.DOMAINS_CRON },
        { name: JOB_NAMES.SITES_VERIFY_DOMAINS, data: {} },
      )
      .then(() => this.logger.log('Custom-domain checks scheduled'))
      .catch((error: Error) =>
        this.logger.warn(`Could not schedule custom-domain checks: ${error.message}`),
      );
    this.logger.log(`Listening on queue "${QUEUE_NAMES.SITES}" (${this.env.DOMAINS_CRON})`);
  }

  async onModuleDestroy(): Promise<void> {
    await this.worker?.close();
    await this.queue?.close();
  }

  async run(now: Date, check: DnsCheck = checkDomainDns): Promise<DomainRunReport> {
    const report: DomainRunReport = { checked: 0, verified: 0, errors: 0 };
    const since = new Date(now.getTime() - DOMAIN_RULES.AUTO_CHECK_HOURS * HOUR_MS);
    const target = this.env.SITES_CNAME_TARGET ?? `sites.${this.env.SITES_ROOT_DOMAIN}`;

    const pending = await this.prisma.company.findMany({
      where: {
        customDomain: { not: null },
        domainVerifiedAt: null,
        domainToken: { not: null },
        domainRequestedAt: { gte: since },
      },
      select: {
        id: true,
        ownerId: true,
        subdomain: true,
        customDomain: true,
        domainToken: true,
      },
      orderBy: { domainCheckedAt: { sort: 'asc', nulls: 'first' } },
      take: BATCH,
    });

    for (const company of pending) {
      const domain = company.customDomain;
      const token = company.domainToken;
      if (!domain || !token) continue;
      report.checked += 1;
      let result: DomainDnsResult;
      try {
        result = await check({ domain, token, target });
      } catch (error) {
        // A resolver outage is not the seller's mistake: leave the state alone and try later.
        report.errors += 1;
        this.logger.warn(`DNS check failed for ${domain}: ${(error as Error).message}`);
        continue;
      }

      // The WHERE keeps this safe if the seller changed the domain while we were checking.
      const updated = await this.prisma.company.updateMany({
        where: { id: company.id, customDomain: domain, domainVerifiedAt: null },
        data: {
          domainCheckedAt: now,
          domainError: result.error,
          ...(result.verified ? { domainVerifiedAt: now } : {}),
        },
      });
      if (!result.verified || updated.count === 0) continue;

      report.verified += 1;
      await this.forget(company);
      await this.dispatcher.dispatch({
        userId: company.ownerId,
        type: 'SYSTEM',
        title: `${domain} is connected`,
        body: result.routed
          ? 'We found your DNS record, so your website now opens on your own domain. A secure certificate is issued automatically on the first visit.'
          : `We found your ownership record. To finish, point ${domain} at ${target} (a CNAME record, or an A record for a bare domain) so visitors reach your website. A secure certificate is issued automatically once they do.`,
        link: '/seller/website',
        ctaLabel: 'Open My website',
      });
    }
    if (report.checked) this.logger.log(report, 'Custom-domain run finished');
    return report;
  }

  /** Drops cached host resolutions so the verified domain takes effect at once. */
  private async forget(company: { subdomain: string | null; customDomain: string | null }) {
    const hosts = [
      company.subdomain ? `${company.subdomain}.${this.env.SITES_ROOT_DOMAIN}` : null,
      company.customDomain,
      company.customDomain?.startsWith('www.')
        ? company.customDomain.slice(4)
        : company.customDomain
          ? `www.${company.customDomain}`
          : null,
    ].filter((h): h is string => Boolean(h));
    if (hosts.length) await this.redis.client.del(...hosts.map(cacheKey)).catch(() => undefined);
  }
}
