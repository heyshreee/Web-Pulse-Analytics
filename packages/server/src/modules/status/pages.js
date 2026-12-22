import { Router } from 'express';
import { isUuid } from '../../utils/uuid.js';
import { bool, endpoint, integer, slug, text } from './api.js';

const router = Router();
const handle = endpoint.bind(null, 'status_branding');
const organization = { organizationId: isUuid };
const page = {
  name: text(100),
  monogram: (value) => typeof value === 'string' && /^[A-Z0-9]{0,3}$/.test(value),
  slug,
  color: (value) => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value),
};
const component = { name: text(100), visible: bool, position: integer(0, 10000) };

router.get('/workspaces', endpoint('status_workspaces', 'workspace.list'));
router.get('/pages', handle('page.list', organization, ['organizationId']));
router.post('/pages', handle('page.create', { ...organization, ...page }, ['organizationId', 'name', 'slug']));
router.get('/pages/:id', handle('page.get'));
router.patch('/pages/:id', handle('page.edit', page));
router.delete('/pages/:id', handle('page.archive'));
router.post('/pages/:id/publish', handle('page.publish'));
router.post('/pages/:id/unpublish', handle('page.unpublish'));
router.get('/pages/:id/components', handle('component.list'));
router.post('/pages/:id/components', handle('component.create', component, ['name']));
router.get('/components/:id', handle('component.get'));
router.patch('/components/:id', handle('component.edit', component));
router.delete('/components/:id', handle('component.delete'));

export default router;
