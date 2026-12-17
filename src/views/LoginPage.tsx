import { Layout } from './Layout';

export function LoginPage(props: { error?: string }) {
  return (
    <Layout title="Admin · Navetta" css="/css/admin.css">
      <main class="login">
        <h1>Navetta, admin</h1>
        <form method="post" action="/admin/login">
          <label>Password<input type="password" name="password" autocomplete="current-password" required autofocus /></label>
          {props.error && <p class="msg err">{props.error}</p>}
          <button type="submit">Entra</button>
        </form>
      </main>
    </Layout>
  );
}
