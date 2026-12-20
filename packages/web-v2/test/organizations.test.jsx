import { expect, test } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import Organizations, { OrganizationDetails } from '../src/components/settings/Organizations';
import { Deployment } from '../src/context/deployment';

const projects = [
  { id: 'owned', name: 'Owned project', isOwner: true },
  { id: 'shared', name: 'Shared site', isOwner: false },
];
const members = ['owner', 'admin', 'member', 'viewer'].map((role) => ({
  id: role,
  email: role + '@example.test',
  role,
  status: 'active',
}));
const details = (role, status = 'active') =>
  renderToStaticMarkup(
    <OrganizationDetails
      org={{ id: 'tenant', role, status, members, projects: [] }}
      projects={projects}
      userId={role}
    />,
  );

test('organizations load only in Cloud with an authenticated account', () => {
  const panel = (cloud, userId) =>
    renderToStaticMarkup(
      <Deployment.Provider value={{ cloud }}>
        <Organizations userId={userId} projects={projects} />
      </Deployment.Provider>,
    );
  expect(panel(false, 'owner')).toBe('');
  expect(panel(true, null)).toBe('');
  expect(panel(true, 'owner')).toContain('Loading organizations');
});

test('pending membership cannot manage a roster or projects before acceptance', () => {
  const invite = details('admin', 'pending');
  expect(invite).toContain('Accept invitation');
  expect(invite).not.toMatch(/Invite email|Save role|Delete organization|Linked projects/);
});

test('project linking is owner only and admin controls exclude peers and owners', () => {
  const owner = details('owner');
  expect(owner).toContain('Delete organization');
  expect(owner).toContain('Owned project');
  expect(owner).not.toContain('Shared site');
  expect(owner).toContain('Role for admin@example.test');
  const admin = details('admin');
  expect(admin).toContain('Role for member@example.test');
  expect(admin).not.toMatch(/Role for (admin|owner)@|Delete organization|Link project|Rename/);
  for (const role of ['member', 'viewer']) {
    expect(details(role)).not.toMatch(/Invite email|Save role|Delete organization|Link project/);
    expect(details(role)).toContain('Leave organization');
  }
});
