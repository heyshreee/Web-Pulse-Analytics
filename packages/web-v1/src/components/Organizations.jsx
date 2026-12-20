import { useEffect, useState } from 'react';
import { apiRequest } from '../utils/api';
import { useDeployment } from '../context/deployment';

const row = 'flex flex-wrap items-center gap-2';
const input = 'min-w-0 max-w-full bg-transparent rounded border border-[var(--wp-border-default)] p-2';
const button = 'wp-btn wp-btn-secondary h-8 px-3 text-xs';

function submit(action) {
  return (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    action(Object.fromEntries(new FormData(form))).then((saved) => {
      if (saved) form.reset();
    });
  };
}

export function OrganizationDetails({ org, projects, userId, save }) {
  const path = '/' + encodeURIComponent(org.id);
  const memberPath = (id) => path + '/members/' + encodeURIComponent(id);
  const remove = (url, prompt) => {
    if (window.confirm(prompt)) save('DELETE', url);
  };
  if (org.status === 'pending') {
    const invite = org.members.find((m) => m.id === userId);
    return invite ? (
      <div className={row}>
        <span>Invited as {org.role}</span>
        <button className={button} onClick={() => save('PATCH', memberPath(invite.id), { status: 'active' })}>
          Accept invitation
        </button>
        <button className={button} onClick={() => remove(memberPath(invite.id), 'Decline this invitation?')}>
          Decline
        </button>
      </div>
    ) : (
      <p>Invitation unavailable.</p>
    );
  }
  if (org.status !== 'active') return <p>Membership unavailable.</p>;
  const owner = org.role === 'owner';
  const roles = owner ? ['viewer', 'member', 'admin'] : org.role === 'admin' ? ['viewer', 'member'] : [];
  const options = roles.map((role) => (
    <option key={role} value={role}>
      {role}
    </option>
  ));
  const available = projects.filter(
    (p) => p.isOwner === true && !org.projects.some((item) => item.id === p.id),
  );
  return (
    <>
      {owner && (
        <form className={row} onSubmit={submit((data) => save('PATCH', path, data))}>
          <input
            className={input}
            aria-label="Organization name"
            name="name"
            maxLength={100}
            required
            defaultValue={org.name}
          />
          <button className={button}>Rename</button>
        </form>
      )}
      <h3 className="wp-title-card">Membership</h3>
      {roles.length > 0 && (
        <form className={row} onSubmit={submit((data) => save('POST', path + '/members', data))}>
          <input
            className={input}
            aria-label="Invite email"
            name="email"
            type="email"
            placeholder="Account email"
            required
          />
          <select
            className="max-w-full bg-[var(--wp-bg-surface)] rounded border border-[var(--wp-border-default)] p-2"
            name="role"
            aria-label="Invitation role"
          >
            {options}
          </select>
          <button className={button}>Invite</button>
        </form>
      )}
      {org.members.map((member) => (
        <div key={member.id} className={row}>
          <span style={{ overflowWrap: 'anywhere' }}>
            {member.email} · {member.role} · {member.status}
          </span>
          {roles.includes(member.role) && member.id !== userId && (
            <>
              <form className={row} onSubmit={submit((data) => save('PATCH', memberPath(member.id), data))}>
                <select
                  key={member.role}
                  className="max-w-full bg-[var(--wp-bg-surface)] rounded border border-[var(--wp-border-default)] p-2"
                  aria-label={'Role for ' + member.email}
                  name="role"
                  defaultValue={member.role}
                >
                  {options}
                </select>
                <button className={button}>Save role</button>
              </form>
              <button
                className={button}
                onClick={() =>
                  remove(memberPath(member.id), 'Remove ' + member.email + ' from this organization?')
                }
              >
                Remove
              </button>
            </>
          )}
        </div>
      ))}
      <h3 className="wp-title-card">Linked projects</h3>
      <p>Members still need separate project access. Only projects you can access appear here.</p>
      {org.projects.length === 0 && <p>No visible projects.</p>}
      {org.projects.map((project) => (
        <div className={row} key={project.id}>
          <span>{project.name}</span>
          {owner && (
            <button
              className={button}
              onClick={() =>
                remove(path + '/projects/' + encodeURIComponent(project.id), 'Unlink ' + project.name + '?')
              }
            >
              Unlink
            </button>
          )}
        </div>
      ))}
      {owner && available.length > 0 && (
        <form className={row} onSubmit={submit((data) => save('POST', path + '/projects', data))}>
          <select
            className="max-w-full bg-[var(--wp-bg-surface)] rounded border border-[var(--wp-border-default)] p-2"
            aria-label="Owned project"
            name="projectId"
          >
            {available.map((p) => (
              <option value={p.id} key={p.id}>
                {p.name}
              </option>
            ))}
          </select>
          <button className={button}>Link project</button>
        </form>
      )}
      {owner ? (
        <button
          className={button}
          onClick={() => remove(path, 'Delete organization ' + org.name + ' and all memberships?')}
        >
          Delete organization
        </button>
      ) : (
        <button className={button} onClick={() => remove(memberPath(userId), 'Leave ' + org.name + '?')}>
          Leave organization
        </button>
      )}
    </>
  );
}

export default function Organizations({ userId }) {
  const { cloud } = useDeployment();
  const [list, setList] = useState(null);
  const [selected, setSelected] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [revision, setRevision] = useState(0);
  const [projects, setProjects] = useState([]);
  useEffect(() => {
    if (!cloud || !userId) return;
    let active = true;
    Promise.all([apiRequest('/organizations'), apiRequest('/projects')])
      .then((data) => {
        if (active) {
          setList(data[0]);
          setProjects(data[1]);
          setError('');
        }
      })
      .catch((err) => {
        if (active)
          setError(
            err.status === 503 ? 'Organization service unavailable.' : 'Could not load organizations.',
          );
      });
    return () => {
      active = false;
    };
  }, [cloud, userId, revision]);

  if (!cloud || !userId) return null;
  const org = list?.find((item) => item.id === selected) || list?.[0];
  function reload() {
    setList(null);
    setError('');
    setRevision((value) => value + 1);
  }
  async function save(method, suffix, data) {
    setBusy(true);
    try {
      const result = await apiRequest('/organizations' + suffix, { method, body: JSON.stringify(data) });
      setSelected(result?.id || '');
      reload();
      return true;
    } catch (err) {
      setError(err.status === 503 ? 'Organization service unavailable.' : err.message);
      return false;
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="wp-panel p-4 space-y-3 text-xs">
      <h2 className="wp-title-card">Organizations</h2>
      {error && (
        <div role="alert" className={row}>
          {error}
          <button className={button} onClick={reload} disabled={busy}>
            Refresh
          </button>
        </div>
      )}
      {!list && !error && <p role="status">Loading organizations…</p>}
      {list && (
        <fieldset disabled={busy} className="space-y-3 min-w-0">
          <form className={row} onSubmit={submit((data) => save('POST', '', data))}>
            <input
              className={input}
              name="name"
              maxLength={100}
              placeholder="New organization"
              aria-label="New organization"
              required
            />
            <button className={button}>Create organization</button>
          </form>
          {org && (
            <>
              <select
                aria-label="Selected organization"
                className="max-w-full bg-[var(--wp-bg-surface)] rounded border border-[var(--wp-border-default)] p-2"
                value={org.id}
                onChange={(event) => {
                  setSelected(event.target.value);
                  setError('');
                }}
              >
                {list.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name} · {item.role}
                    {item.status === 'pending' ? ' (invited)' : ''}
                  </option>
                ))}
              </select>
              <OrganizationDetails key={org.id} org={org} userId={userId} projects={projects} save={save} />
            </>
          )}
        </fieldset>
      )}
    </section>
  );
}
