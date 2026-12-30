import './styles.css';
import { renderDashboard } from './dashboard.mjs';

const status = document.querySelector('#status');

function showError(message) {
  status.textContent = message;
  status.classList.add('status-panel--error');
  status.setAttribute('role', 'alert');
}

async function start() {
  try {
    const response = await fetch('./dashboard.json', { cache: 'no-store', headers: { Accept: 'application/json' } });
    if (!response.ok) throw new Error(`Local dashboard data could not be loaded (HTTP ${response.status}).`);
    const payload = await response.json();
    renderDashboard(payload);
    status.hidden = true;
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Local dashboard data could not be loaded.';
    showError(`${message} Place the generated dashboard.json beside the served index.html and reload. No API credentials or raw records are requested by this page.`);
  }
}

start();
