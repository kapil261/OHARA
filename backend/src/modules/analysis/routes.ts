import { Router } from 'express';
import { z } from 'zod';
import { requireConsent } from '../../lib/consent.js';
import { parse } from '../../lib/validate.js';
import { requirePatientAccess } from '../../middleware/access.js';
import { requireAuth, requireUser } from '../../middleware/auth.js';
import { ANALYSIS_RANGES, analysisFor, type AnalysisRange } from './service.js';

export const analysisRouter = Router();

const query = z.object({
  range: z.coerce
    .number()
    .refine((n): n is AnalysisRange => (ANALYSIS_RANGES as readonly number[]).includes(n), 'range must be 7, 14 or 30')
    .default(7),
});

/** Care analysis for the family and health worker (not the elder's phone). Needs analytics consent. */
analysisRouter.get('/patients/:patientId/analysis', requireAuth, requireUser, requirePatientAccess('view'), async (req, res) => {
  const q = parse(query, req.query);
  await requireConsent(req.access!.patientId, 'analytics');
  res.json(await analysisFor(req.access!.patientId, q.range as AnalysisRange));
});

/** The detailed analysis dashboard: everything above plus series, trends, period comparison and risk level. */
analysisRouter.get('/patients/:patientId/analysis/dashboard', requireAuth, requireUser, requirePatientAccess('view'), async (req, res) => {
  const q = parse(query, req.query);
  await requireConsent(req.access!.patientId, 'analytics');
  res.json(await analysisFor(req.access!.patientId, q.range as AnalysisRange, new Date(), 'dashboard'));
});
