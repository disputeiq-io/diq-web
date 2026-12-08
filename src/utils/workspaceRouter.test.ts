import { describe, expect, it } from 'vitest';

import {
  buildWorkspacePath,
  getWorkspacePageTitle,
  isCaseScopedSection,
  parseWorkspaceRoute,
} from './workspaceRouter';

describe('workspaceRouter', () => {
  describe('isCaseScopedSection', () => {
    it('returns true only for case-scoped workspace sections', () => {
      expect(isCaseScopedSection('evidence-idp')).toBe(true);
      expect(isCaseScopedSection('events-dlq')).toBe(true);
      expect(isCaseScopedSection('ai-triage')).toBe(true);

      expect(isCaseScopedSection('queue')).toBe(false);
      expect(isCaseScopedSection('file-dispute')).toBe(false);
      expect(isCaseScopedSection('policy-rulebook')).toBe(false);
      expect(isCaseScopedSection('evals-resilience')).toBe(false);
      expect(isCaseScopedSection('analytics')).toBe(false);
    });
  });

  describe('parseWorkspaceRoute', () => {
    it('parses root and queue routes', () => {
      expect(parseWorkspaceRoute('/')).toEqual({ section: 'queue', caseId: null });
      expect(parseWorkspaceRoute('/queue')).toEqual({ section: 'queue', caseId: null });
      expect(parseWorkspaceRoute('/queue/')).toEqual({ section: 'queue', caseId: null });
    });

    it('parses file-dispute, policy-rulebook, and quality-lab routes', () => {
      expect(parseWorkspaceRoute('/file-dispute')).toEqual({
        section: 'file-dispute',
        caseId: null,
      });
      expect(parseWorkspaceRoute('/file-dispute/')).toEqual({
        section: 'file-dispute',
        caseId: null,
      });
      expect(parseWorkspaceRoute('/policy-rulebook')).toEqual({
        section: 'policy-rulebook',
        caseId: null,
      });
      expect(parseWorkspaceRoute('/quality-lab')).toEqual({
        section: 'evals-resilience',
        caseId: null,
      });
      expect(parseWorkspaceRoute('/analytics')).toEqual({
        section: 'analytics',
        caseId: null,
      });
    });

    it('parses case-scoped routes with and without caseId', () => {
      expect(parseWorkspaceRoute('/cases/abc-123/evidence')).toEqual({
        section: 'evidence-idp',
        caseId: 'abc-123',
      });
      expect(parseWorkspaceRoute('/cases/abc-123/events')).toEqual({
        section: 'events-dlq',
        caseId: 'abc-123',
      });
      expect(parseWorkspaceRoute('/cases/abc-123/ai-triage')).toEqual({
        section: 'ai-triage',
        caseId: 'abc-123',
      });

      expect(parseWorkspaceRoute('/evidence')).toEqual({
        section: 'evidence-idp',
        caseId: null,
      });
      expect(parseWorkspaceRoute('/events')).toEqual({
        section: 'events-dlq',
        caseId: null,
      });
      expect(parseWorkspaceRoute('/ai-triage')).toEqual({
        section: 'ai-triage',
        caseId: null,
      });
    });

    it('decodes URL-encoded case IDs and degrades safely on malformed or blank segments', () => {
      expect(parseWorkspaceRoute('/cases/case%20id%2F1/evidence')).toEqual({
        section: 'evidence-idp',
        caseId: 'case id/1',
      });
      expect(() => parseWorkspaceRoute('/cases/%E0%A4%A/ai-triage')).not.toThrow();
      expect(parseWorkspaceRoute('/cases/%E0%A4%A/ai-triage')).toEqual({
        section: 'ai-triage',
        caseId: null,
      });
      expect(parseWorkspaceRoute('/cases/%20%20/ai-triage')).toEqual({
        section: 'ai-triage',
        caseId: null,
      });
    });

    it('falls back to queue for unknown paths', () => {
      expect(parseWorkspaceRoute('/unknown/path')).toEqual({ section: 'queue', caseId: null });
    });
  });

  describe('buildWorkspacePath', () => {
    it('builds canonical paths for all sections with and without caseId', () => {
      expect(buildWorkspacePath('queue', null)).toBe('/queue');
      expect(buildWorkspacePath('queue', 'abc-123')).toBe('/queue');
      expect(buildWorkspacePath('file-dispute', null)).toBe('/file-dispute');
      expect(buildWorkspacePath('policy-rulebook', null)).toBe('/policy-rulebook');
      expect(buildWorkspacePath('evals-resilience', null)).toBe('/quality-lab');
      expect(buildWorkspacePath('analytics', null)).toBe('/analytics');

      expect(buildWorkspacePath('evidence-idp', 'abc-123')).toBe('/cases/abc-123/evidence');
      expect(buildWorkspacePath('evidence-idp', 'case id/1')).toBe('/cases/case%20id%2F1/evidence');
      expect(buildWorkspacePath('evidence-idp', null)).toBe('/evidence');
      expect(buildWorkspacePath('evidence-idp', '')).toBe('/evidence');

      expect(buildWorkspacePath('events-dlq', 'abc-123')).toBe('/cases/abc-123/events');
      expect(buildWorkspacePath('events-dlq', null)).toBe('/events');

      expect(buildWorkspacePath('ai-triage', 'abc-123')).toBe('/cases/abc-123/ai-triage');
      expect(buildWorkspacePath('ai-triage', null)).toBe('/ai-triage');
    });
  });

  describe('getWorkspacePageTitle', () => {
    it('formats descriptive document titles for non-case and case-scoped sections', () => {
      expect(getWorkspacePageTitle('queue', null, 'DisputeIQ')).toBe('Triage Queue · DisputeIQ');
      expect(getWorkspacePageTitle('file-dispute', null, 'DisputeIQ')).toBe(
        'File Dispute · DisputeIQ',
      );
      expect(getWorkspacePageTitle('ai-triage', 'NET-ALPHA-9042', 'DisputeIQ')).toBe(
        'NET-ALPHA-9042 · AI Triage & Copilot · DisputeIQ',
      );
      expect(getWorkspacePageTitle('evidence-idp', null, 'DisputeIQ')).toBe(
        'Evidence IDP Lab · DisputeIQ',
      );
      expect(getWorkspacePageTitle('policy-rulebook', null, 'DisputeIQ')).toBe(
        'Policy Rulebook · DisputeIQ',
      );
      expect(getWorkspacePageTitle('evals-resilience', null, 'DisputeIQ')).toBe(
        'Quality & Resilience Lab · DisputeIQ',
      );
      expect(getWorkspacePageTitle('analytics', null, 'DisputeIQ')).toBe(
        'Analytics & Recovery · DisputeIQ',
      );
    });
  });
});
