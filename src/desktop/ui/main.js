// The only page bundled in the app: it asks which server to open, the first
// time and from "Change Server…". Everything else is the hosted editor.
const invoke = (cmd, args) => window.__TAURI_INTERNALS__.invoke(cmd, args);

const form = document.getElementById('form');
const input = document.getElementById('url');
const error = document.getElementById('error');
const go = document.getElementById('go');
const back = document.getElementById('back');

let current = null;

const showError = (message) => {
  error.textContent = message;
  error.hidden = !message;
};

const connect = async (url) => {
  go.disabled = true;
  showError('');
  try {
    await invoke('set_server_url', { url });
  } catch (reason) {
    showError(String(reason));
    go.disabled = false;
  }
};

form.addEventListener('submit', (event) => {
  event.preventDefault();
  const value = input.value.trim();
  if (!value) {
    showError('Enter the address of your writing space.');
    return;
  }
  void connect(value);
});

back.addEventListener('click', () => {
  if (current) {
    void connect(current);
  }
});

invoke('get_config').then((config) => {
  current = config.server_url;
  input.value = (config.server_url || config.default_url || '').replace(/^https:\/\//, '');
  back.hidden = !current;
  input.focus();
  input.select();
});
