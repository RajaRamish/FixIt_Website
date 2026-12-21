const express = require('express');
const helmet = require('helmet');
const morgan = require('morgan');
const mongoSanitize = require('express-mongo-sanitize');

const env = require('./config/env');
const corsMiddleware = require('./config/cors');
const routes = require('./routes');
const uploads = require('./routes/uploadRoutes');
const { generalLimiter } = require('./middleware/rateLimiter');
const notFound = require('./middleware/notFound');
const errorHandler = require('./middleware/errorHandler');

const app = express();

// Needed so rate limiting sees the real client IP behind a proxy (e.g. Render).
app.set('trust proxy', env.trustProxy);

app.use(helmet());
app.use(corsMiddleware);
if (env.isDevelopment) app.use(morgan('dev'));

app.use(express.json({ limit: '10kb' }));
app.use(mongoSanitize()); // strips $ and . operators from body/query/params (NoSQL injection)

app.use('/api', generalLimiter);
app.use('/api/v1/uploads', uploads.router);
app.use('/api/v1', routes);
// The frontend runs on another origin, so images must be embeddable there.
app.get('/uploads/:id', uploads.serveImage);
// Images uploaded before database storage are still on disk.
app.use('/uploads', express.static(uploads.UPLOAD_DIR, {
  setHeaders: (res) => res.set('Cross-Origin-Resource-Policy', 'cross-origin'),
}));
app.use('/api/v1', routes);

app.use(notFound);
app.use(errorHandler);

module.exports = app;
