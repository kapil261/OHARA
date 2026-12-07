import { Router } from 'express';
import { z } from 'zod';
import { features } from '../../config/env.js';
import { asr, translate, tts } from '../../integrations/bhashini.js';
import { mlTts } from '../../integrations/mlClient.js';
import { logger } from '../../lib/logger.js';
import { AppError } from '../../utils/errors.js';
import { parse } from '../../lib/validate.js';
import { requireAuth } from '../../middleware/auth.js';

/** Bhashini proxy (free govt API). Without keys every route returns 503 VOICE_NOT_CONFIGURED and the app uses browser speech. */
export const voiceRouter = Router();

const language = z.string().trim().min(2).max(20).default('English');

/** Speech: Bhashini when its keys are set, otherwise (or when Bhashini fails) the open-source voices in the AI service. */
voiceRouter.post('/voice/tts', requireAuth, async (req, res) => {
  const b = parse(z.object({ text: z.string().trim().min(1).max(500), language, gender: z.enum(['female', 'male']).default('female') }), req.body);
  if (features.bhashini) {
    try {
      return res.json({ ...(await tts(b.text, b.language, b.gender)), engine: 'bhashini' });
    } catch (err) {
      logger.warn({ err: (err as Error).message }, 'Bhashini TTS failed, trying the open-source voice');
    }
  }
  const out = await mlTts(b.text, b.language);
  if (!out) throw new AppError(503, 'VOICE_NOT_CONFIGURED', 'No speech service is available right now');
  res.json({ audioBase64: out.audioBase64, mimeType: out.mimeType, engine: 'open-source' });
});

voiceRouter.post('/voice/asr', requireAuth, async (req, res) => {
  // ~2 MB of base64 ≈ 60s of 16 kHz mono WAV.
  const b = parse(z.object({ audioBase64: z.string().min(16).max(2_800_000), language }), req.body);
  res.json(await asr(b.audioBase64, b.language));
});

voiceRouter.post('/voice/translate', requireAuth, async (req, res) => {
  const b = parse(z.object({ text: z.string().trim().min(1).max(1000), from: z.string().min(2).max(20), to: z.string().min(2).max(20) }), req.body);
  res.json(await translate(b.text, b.from, b.to));
});
