// Demo-only form handling: validates and shows a summary. Never sends anything.
(() => {
  const form = document.getElementById('application');
  const error = document.getElementById('form-error');
  const submitted = document.getElementById('submitted');
  const summary = document.getElementById('summary');

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const missing = [...form.querySelectorAll('[required]')]
      .filter((field) => (field.type === 'radio'
        ? !form.querySelector(`input[name="${field.name}"]:checked`)
        : field.type === 'checkbox' ? !field.checked : !field.value.trim()))
      .map((field) => (field.type === 'radio' ? 'Work authorization' : field.closest('label')?.textContent.replace('*', '').trim().replace(/\.$/, '') || field.name));
    const unique = [...new Set(missing)];
    if (unique.length) {
      error.hidden = false;
      error.textContent = `Please complete: ${unique.join(', ')}.`;
      return;
    }
    error.hidden = true;
    summary.replaceChildren();
    for (const [name, value] of new FormData(form)) {
      const shown = value instanceof File ? value.name : String(value);
      if (!shown) continue;
      const dt = document.createElement('dt');
      dt.textContent = name;
      const dd = document.createElement('dd');
      dd.textContent = shown;
      summary.append(dt, dd);
    }
    form.hidden = true;
    submitted.hidden = false;
    submitted.focus();
  });

  document.getElementById('start-over').addEventListener('click', () => {
    form.reset();
    form.hidden = false;
    submitted.hidden = true;
  });
})();
