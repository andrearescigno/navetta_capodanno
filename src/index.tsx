import { Hono } from 'hono';
import type { Bindings } from './env';
import { publicApi } from './routes/public';
import { admin } from './routes/admin';

const app = new Hono<{ Bindings: Bindings }>();

app.get('/health', (c) => c.text('ok'));
app.route('/', publicApi);
app.route('/', admin);

export default app;
