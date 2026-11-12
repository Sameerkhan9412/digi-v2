import { classicIndustrialV1 } from './templates/classic-industrial';
import { exportProV1 } from './templates/export-pro';
import { modernMinimalV1 } from './templates/modern-minimal';
import type { SiteTemplate } from './types';

/**
 * Template registry: `template` × `version` (ADR-0017). A v2 is added here next to its v1, so
 * sites on v1 keep their look until the seller switches.
 */
const TEMPLATES: Record<string, Record<string, SiteTemplate>> = {
  'classic-industrial': { v1: classicIndustrialV1 },
  'modern-minimal': { v1: modernMinimalV1 },
  'export-pro': { v1: exportProV1 },
};

export function getTemplate(id: string, version: string): SiteTemplate {
  const versions = TEMPLATES[id] ?? TEMPLATES['classic-industrial']!;
  return versions[version] ?? versions.v1 ?? classicIndustrialV1;
}

export const TEMPLATE_IDS = Object.keys(TEMPLATES);
