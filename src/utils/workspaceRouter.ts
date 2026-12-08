import type { WorkspaceSection } from '../types/dispute';

/**
 * Parsed client-side route state for the DisputeIQ analyst workspace.
 */
export interface WorkspaceRoute {
  readonly section: WorkspaceSection;
  readonly caseId: string | null;
}

const CASE_SCOPED_SECTIONS: ReadonlySet<WorkspaceSection> = new Set([
  'evidence-idp',
  'events-dlq',
  'ai-triage',
]);

const STATIC_ROUTE_MAP: ReadonlyMap<string, WorkspaceSection> = new Map([
  ['/', 'queue'],
  ['/queue', 'queue'],
  ['/file-dispute', 'file-dispute'],
  ['/evidence', 'evidence-idp'],
  ['/events', 'events-dlq'],
  ['/ai-triage', 'ai-triage'],
  ['/policy-rulebook', 'policy-rulebook'],
  ['/quality-lab', 'evals-resilience'],
  ['/analytics', 'analytics'],
]);

const CASE_SUBPATH_TO_SECTION: ReadonlyMap<string, WorkspaceSection> = new Map([
  ['evidence', 'evidence-idp'],
  ['events', 'events-dlq'],
  ['ai-triage', 'ai-triage'],
]);

const CASE_SECTION_TO_SUBPATH: ReadonlyMap<WorkspaceSection, string> = new Map([
  ['evidence-idp', 'evidence'],
  ['events-dlq', 'events'],
  ['ai-triage', 'ai-triage'],
]);

const SECTION_DEFAULT_PATH: Readonly<Record<WorkspaceSection, string>> = {
  queue: '/queue',
  'file-dispute': '/file-dispute',
  'evidence-idp': '/evidence',
  'events-dlq': '/events',
  'ai-triage': '/ai-triage',
  'policy-rulebook': '/policy-rulebook',
  'evals-resilience': '/quality-lab',
  analytics: '/analytics',
};

const SECTION_TITLES: Readonly<Record<WorkspaceSection, string>> = {
  queue: 'Triage Queue',
  'file-dispute': 'File Dispute',
  'evidence-idp': 'Evidence IDP Lab',
  'events-dlq': 'Events & DLQ',
  'ai-triage': 'AI Triage & Copilot',
  'policy-rulebook': 'Policy Rulebook',
  'evals-resilience': 'Quality & Resilience Lab',
  analytics: 'Analytics & Recovery',
};

function normalizePathname(pathname: string): string {
  const trimmed = pathname.replace(/\/+$/, '');
  return trimmed === '' ? '/' : trimmed;
}

function decodeCaseIdSegment(rawSegment: string): string | null {
  try {
    const decoded = decodeURIComponent(rawSegment);
    return decoded.trim() === '' ? null : decoded;
  } catch {
    return null;
  }
}

/**
 * Returns true when the workspace section operates on a selected dispute case.
 */
export function isCaseScopedSection(section: WorkspaceSection): boolean {
  return CASE_SCOPED_SECTIONS.has(section);
}

/**
 * Parses a browser pathname into a workspace section and optional decoded case ID.
 */
export function parseWorkspaceRoute(pathname: string): WorkspaceRoute {
  const normalized = normalizePathname(pathname);
  const staticSection = STATIC_ROUTE_MAP.get(normalized);
  if (staticSection !== undefined) {
    return { section: staticSection, caseId: null };
  }

  const segments = normalized.slice(1).split('/');
  if (segments.length === 3 && segments[0] === 'cases') {
    const rawCaseId = segments[1];
    const subPath = segments[2];
    const caseSection = subPath !== undefined ? CASE_SUBPATH_TO_SECTION.get(subPath) : undefined;
    if (caseSection !== undefined && rawCaseId !== undefined) {
      return {
        section: caseSection,
        caseId: decodeCaseIdSegment(rawCaseId),
      };
    }
  }

  return { section: 'queue', caseId: null };
}

/**
 * Builds the canonical URL pathname for a workspace section and optional case ID.
 */
export function buildWorkspacePath(
  section: WorkspaceSection,
  caseId: string | null = null,
): string {
  const subPath = CASE_SECTION_TO_SUBPATH.get(section);
  if (subPath !== undefined && caseId !== null && caseId.trim() !== '') {
    return `/cases/${encodeURIComponent(caseId)}/${subPath}`;
  }
  return SECTION_DEFAULT_PATH[section];
}

/**
 * Formats a descriptive browser document title for the active workspace view.
 */
export function getWorkspacePageTitle(
  section: WorkspaceSection,
  caseReference: string | null,
  serviceName = 'DisputeIQ',
): string {
  const sectionTitle = SECTION_TITLES[section];
  if (isCaseScopedSection(section) && caseReference !== null && caseReference.trim() !== '') {
    return `${caseReference} · ${sectionTitle} · ${serviceName}`;
  }
  return `${sectionTitle} · ${serviceName}`;
}
