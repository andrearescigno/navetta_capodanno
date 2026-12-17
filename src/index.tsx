import { Hono } from 'hono';
import type { Bindings } from './env';
import { publicApi } from './routes/public';

const app = new Hono<{ Bindings: Bindings }>();

app.get('/health', (c) => c.text('ok'));
app.route('/', publicApi);

export default app;
