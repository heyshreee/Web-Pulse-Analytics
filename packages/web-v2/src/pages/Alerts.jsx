import { useState, useEffect, useCallback } from 'react';
import Icon from '../components/ui/Icon';
import { Button } from '../components/ui/Button';
import { PageHead } from '../components/ui/Page';
import { Card, CardHead, CardTitle, CardSub, CardBody } from '../components/ui/Card';
import { Dialog } from '../components/ui/Overlay';
import { Badge } from '../components/ui/Display';
import { EmptyState } from '../components/ui/State';
import { useToast } from '../context/ToastContext';
import { useProject } from '../context/ProjectContext';
import { getAlerts, createAlert, deleteAlert } from '../lib/supabase/alerts';

export default function Alerts() {
  const { showToast } = useToast();
  const { projects, selectedProjectId } = useProject();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [condition, setCondition] = useState('Visitors spike above');
  const [threshold, setThreshold] = useState('200%');
  const [loadError, setLoadError] = useState(false);
  const [alerts, setAlerts] = useState([]);
  const [loading, setLoading] = useState(true);

  const loadAlerts = useCallback(async () => {
    setLoading(true);
    try {
      const visible = projects.filter(p => selectedProjectId === 'all' || selectedProjectId === p.id);
      const data = await getAlerts(visible.map(p => p.id));
      setAlerts(data.map(a => ({
        id: a.id,
        title: a.name,
        project: visible.find(p => p.id === a.project_id)?.name
      })));
      setLoadError(false);
    } catch {
      setAlerts([]);
      setLoadError(true);
    } finally {
      setLoading(false);
    }
  }, [selectedProjectId, projects]);

  useEffect(() => {
    loadAlerts();
  }, [loadAlerts]);

  const handleCreateAlert = async () => {
    const targetProjId = projects.length === 1 ? projects[0].id
      : projects.find(p => p.id === selectedProjectId)?.id;

    if (!threshold.trim()) {
      showToast('Enter a threshold', 'error');
      return;
    }
    if (!targetProjId) {
      showToast('Please select or create a project first', 'error');
      return;
    }

    try {
      await createAlert({
        projectId: targetProjId,
        name: `${condition} ${threshold}`,
        condition,
        threshold: threshold.trim()
      });
      showToast('Draft saved in this browser', 'success');
      setDialogOpen(false);
      loadAlerts();
    } catch {
      showToast('Could not save this draft', 'error');
    }
  };

  const handleDelete = async (id) => {
    try {
      await deleteAlert(id);
      showToast('Draft removed');
      loadAlerts();
    } catch {
      showToast('Could not remove this draft', 'error');
    }
  };

  return (
    <div className="page animate-fade-in">
      <PageHead
        title="Alerts"
        desc="Draft alert rules for your projects."
        actions={
          <Button icon="plus" onClick={() => setDialogOpen(true)}>
            Add draft
          </Button>
        }
      />

      <div className="space-y-4 mt-4">
        <Card>
          <CardHead>
            <div>
              <CardTitle>Saved drafts</CardTitle>
              <CardSub>Drafts stay in this browser. Monitoring and notifications are unavailable.</CardSub>
            </div>
          </CardHead>
          <CardBody className="p-0">
            {loading ? (
              <div className="p-4 space-y-3">
                {Array.from({ length: 3 }).map((_, i) => (
                  <div key={i} className="p-4 flex items-center justify-between gap-3 border border-border/40 rounded-lg">
                    <div className="flex items-start gap-3 flex-1">
                      <div className="skeleton w-8 h-8 rounded-lg shrink-0 mt-0.5" />
                      <div className="space-y-2 flex-1">
                        <div className="skeleton skeleton--title w-1/3" />
                        <div className="skeleton skeleton--text w-1/4" />
                        <div className="skeleton skeleton--text w-1/2 opacity-70" />
                      </div>
                    </div>
                    <div className="skeleton w-16 h-6 rounded-full" />
                  </div>
                ))}
              </div>
            ) : alerts.length === 0 ? (
              <EmptyState
                icon="flag"
                title={loadError ? 'Could not load drafts' : 'No saved drafts'}
                text="Select a project and save a threshold in this browser."
                actions={
                  <Button icon="plus" onClick={() => setDialogOpen(true)}>
                    Add draft
                  </Button>
                }
              />
            ) : (
              <div className="divide-y divide-border">
                {alerts.map((a) => (
                  <div key={a.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-start gap-3">
                      <span className="p-2 rounded-lg bg-info-soft text-info-text shrink-0 mt-0.5">
                        <Icon name="flag" size={16} />
                      </span>
                      <div>
                        <div className="font-semibold text-foreground text-sm">{a.title}</div>
                        <div className="text-xs text-muted-foreground mt-0.5">{a.project}</div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 self-end sm:self-center">
                      <Badge>Draft</Badge>
                      <button
                        type="button"
                        className="btn btn--ghost btn--sm"
                        onClick={() => handleDelete(a.id)}
                        title="Delete draft"
                      >
                        <Icon name="trash" size={14} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardBody>
        </Card>
      </div>

      <Dialog
        open={dialogOpen}
        onClose={() => setDialogOpen(false)}
        title="New alert draft"
        description="This draft will not send notifications."
        footer={
          <div className="flex w-full items-center justify-between">
            <button type="button" className="btn btn--ghost" onClick={() => setDialogOpen(false)}>
              Cancel
            </button>
            <Button onClick={handleCreateAlert}>Save draft</Button>
          </div>
        }
      >
        <div className="space-y-4">
          <div className="field">
            <label htmlFor="alert-condition" className="label">Condition</label>
            <select id="alert-condition"
              className="select"
              value={condition}
              onChange={(e) => setCondition(e.target.value)}
            >
              <option value="Visitors spike above">Visitors spike above</option>
              <option value="Visitors drop below">Visitors drop below</option>
              <option value="Bounce rate rises above">Bounce rate rises above</option>
              <option value="Events stop arriving">Events stop arriving</option>
            </select>
          </div>

          <div className="field">
            <label className="label" htmlFor="alt-thresh">
              Threshold
            </label>
            <input
              id="alt-thresh"
              className="input"
              value={threshold}
              onChange={(e) => setThreshold(e.target.value)}
              placeholder="e.g. 200%"
            />
          </div>

        </div>
      </Dialog>
    </div>
  );
}
