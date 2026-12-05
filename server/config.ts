import crypto from 'node:crypto';
import dotenv from 'dotenv';

dotenv.config();

export const CONFIG = {
  port: Number(process.env.PORT) || 3000,
  geminiApiKey: process.env.GEMINI_API_KEY || '',
  geminiModel: process.env.GEMINI_MODEL || 'gemini-4-hydrogen',
  geminiEmbedModel: process.env.GEMINI_EMBED_MODEL || 'gemini-embedding-2',
  adaptionApiKey: process.env.ADAPTION_API_KEY || '',
  adaptionBaseUrl: (process.env.ADAPTION_BASE_URL || 'https://api.prod.adaptionlabs.ai').replace(/\/+$/, ''),
  sessionSecret: process.env.ECHO_SESSION_SECRET || crypto.randomBytes(32).toString('hex'),
  appUrl: process.env.APP_URL || 'http://localhost:3000',
  maxFileSizeBytes: 10 * 1024 * 1024, // 10 MB
};

export function isGeminiConfigured(): boolean {
  const key = CONFIG.geminiApiKey.trim();
  return Boolean(key && key !== 'MY_GEMINI_API_KEY');
}

export function isAdaptionConfigured(): boolean {
  return isGeminiConfigured();
}

export function isFirebaseConfigured(): boolean {
  return Boolean(
    process.env.VITE_FIREBASE_API_KEY &&
      process.env.VITE_FIREBASE_PROJECT_ID &&
      process.env.VITE_FIREBASE_PROJECT_ID !== 'remixed-project-id'
  );
}
