import { Router } from 'express';
import { isUuid } from '../../utils/uuid.js';
import { bool, endpoint, text } from './api.js';

const router = Router();
const handle = endpoint.bind(null, 'status_operations_api');
const event = {
  title: text(160),
  visible: bool,
  componentIds: (ids) =>
    Array.isArray(ids) &&
    ids.length > 0 &&
    ids.length <= 50 &&
    ids.every(isUuid) &&
    new Set(ids).size === ids.length,
};
const incident = { ...event, severity: (value) => ['minor', 'major', 'critical'].includes(value) };
const state = (value) => ['investigating', 'identified', 'monitoring', 'resolved'].includes(value);
const utc = (value) =>
  typeof value === 'string' &&
  /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d{3})?Z$/.test(value) &&
  Number.isFinite(Date.parse(value)) &&
  new Date(value).toISOString() === value.replace(/(\d\d:\d\d:\d\d)Z$/, '$1.000Z');
const maintenance = { ...event, startsAt: utc, endsAt: utc };

router.get('/pages/:id/incidents', handle('incident.list'));
router.post(
  '/incidents',
  handle('incident.create', { ...incident, pageId: isUuid }, ['pageId', 'title', 'severity', 'componentIds']),
);
router.get('/incidents/:id', handle('incident.get'));
router.patch('/incidents/:id', handle('incident.edit', { ...incident, state }));
router.post(
  '/incidents/:id/updates',
  handle('update.create', { message: text(2000), internalNote: text(2000), visible: bool }),
);
router.get('/pages/:id/maintenance', handle('maintenance.list'));
router.post(
  '/pages/:id/maintenance',
  handle('maintenance.create', maintenance, ['title', 'startsAt', 'endsAt', 'componentIds']),
);
router.patch('/maintenance/:id', handle('maintenance.edit', maintenance));
router.delete('/maintenance/:id', handle('maintenance.delete'));

export default router;
