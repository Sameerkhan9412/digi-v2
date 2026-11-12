import { Inject, Injectable, Logger, type OnModuleDestroy } from '@nestjs/common';
import { createTransport, type Transporter } from 'nodemailer';
import type SMTPTransport from 'nodemailer/lib/smtp-transport';
import { ENV, type WorkerEnv } from '../config/env';
import { type RenderedEmail } from './templates';

/** Sends rendered emails over SMTP (Mailpit locally, a provider such as SES/Postmark in production). */
@Injectable()
export class MailerService implements OnModuleDestroy {
  private readonly logger = new Logger(MailerService.name);
  private readonly transport: Transporter<SMTPTransport.SentMessageInfo>;

  constructor(@Inject(ENV) private readonly env: WorkerEnv) {
    // Pooling and TLS options can be set on the URL, e.g. smtps://user:pass@host:465?pool=true
    this.transport = createTransport(env.SMTP_URL);
  }

  async send(
    to: string,
    email: RenderedEmail,
    options: {
      cc?: string[];
      attachments?: { filename: string; content: Buffer; contentType: string }[];
    } = {},
  ): Promise<void> {
    const info = await this.transport.sendMail({
      from: this.env.MAIL_FROM,
      to,
      ...(options.cc?.length ? { cc: options.cc } : {}),
      subject: email.subject,
      text: email.text,
      html: email.html,
      ...(options.attachments ? { attachments: options.attachments } : {}),
    });
    this.logger.log({ messageId: info.messageId }, 'Email sent');
  }

  onModuleDestroy(): void {
    this.transport.close();
  }
}
