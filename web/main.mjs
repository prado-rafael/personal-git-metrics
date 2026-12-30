import './styles.css';
import { renderDashboard } from './dashboard.mjs';

const status = document.querySelector('#status');

function showError(message) {
  status.textContent = message;
  status.classList.add('status-panel--error');
  status.setAttribute('role', 'alert');
}

try {
  const serialized = document.querySelector('#dashboard-data')?.textContent;
  if (!serialized) throw new Error('Embedded dashboard data is missing.');
  renderDashboard(JSON.parse(serialized));
  status.hidden = true;
} catch (error) {
  const message = error instanceof Error ? error.message : 'Dashboard data could not be rendered.';
  showError(`${message} Rebuild the standalone dashboard if its embedded computed metrics are invalid.`);
}
