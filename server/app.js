import express from 'express';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import mongoose from 'mongoose';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { authRoutes, userRoutes } from './routes/auth.js';
import { apiRoutes } from './routes/api.js';
import { initializeDatabase } from './config/db.js';

export const app = express();
app.disable('x-powered-by');

const clientOrigin = new URL(process.env.CLIENT_URL || 'http://localhost:5173').origin;
app.use('/api', cors({ origin: clientOrigin, credentials: true }));
app.use('/api', express.json({ limit: '200kb' }), cookieParser());

app.use('/api', async (req, res, next) => {
  try {
    await initializeDatabase();
  } catch (error) {
    console.error('EcoBridge database initialization failed:', error.name);
    return res.status(503).json({ success: false, message: 'The database is unavailable. Please try again later.' });
  }
  next();
});

app.get('/api/health', (req, res) => {
  res.json({ success: true, data: { status: 'ok', database: mongoose.connection.readyState === 1 ? 'connected' : 'disconnected' } });
});

app.use('/api', (req, res, next) => {
  const origin = req.get('origin');
  if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method) && origin && origin !== clientOrigin) {
    return res.status(403).json({ success: false, message: 'This request origin is not allowed.' });
  }
  if (mongoose.connection.readyState !== 1) {
    return res.status(503).json({ success: false, message: 'The database is unavailable. Please try again later.' });
  }
  req.body ??= {};
  next();
});

app.use('/api/auth', authRoutes);
app.use('/api/users', userRoutes);
app.use('/api', apiRoutes);

app.use('/api', (req, res) => res.status(404).json({ success: false, message: 'API route not found.' }));

const clientBuild = fileURLToPath(new URL('../client/dist/', import.meta.url));
if (existsSync(clientBuild)) {
  app.use(express.static(clientBuild));
  app.get('/{*path}', (req, res) => res.sendFile('index.html', { root: clientBuild }));
} else {
  app.get('/', (req, res) => res.send('hello ewaste backend is running'));
}

app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);
  const errorStatus = err.status || err.statusCode || (err.code === 11000 ? 409 : ['ValidationError', 'CastError', 'MulterError'].includes(err.name) ? 400 : 500);
  if (errorStatus === 500) console.error(err.message);
  const message = {
    500: 'Something went wrong. Please try again.',
    409: err.code === 11000 ? 'A record with those details already exists.' : err.message
  }[errorStatus] || (err.code === 'LIMIT_FILE_SIZE' ? 'Each file must be 5 MB or smaller.' : err.message);
  return res.status(errorStatus).json({ success: false, message });
});

export default app;
