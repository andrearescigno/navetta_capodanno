const copy = document.getElementById('copy-link') as HTMLButtonElement | null;

copy?.addEventListener('click', async () => {
  const link = location.origin + location.pathname;
  try {
    await navigator.clipboard.writeText(link);
    copy.textContent = 'Link copiato';
  } catch {
    prompt('Copia il tuo link:', link); // old browsers and in-app ones without clipboard access
  }
});
