import type { Child } from 'hono/jsx';

export function Layout(props: { title: string; css: string; head?: Child; children?: Child }) {
  return (
    <html lang="it">
      <head>
        <meta charset="utf-8" />
        <meta name="viewport" content="width=device-width,initial-scale=1" />
        <meta name="robots" content="noindex" />
        <title>{props.title}</title>
        <link rel="stylesheet" href={props.css} />
        {props.head}
      </head>
      <body>{props.children}</body>
    </html>
  );
}
