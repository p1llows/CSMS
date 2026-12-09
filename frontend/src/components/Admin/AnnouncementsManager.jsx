import axios from 'axios';
import { Check } from 'lucide-react';
import React, { useEffect, useState } from 'react';

import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import AnnouncementBanner from '../Layout/AnnouncementBanner.jsx';
import { useTerm } from '../../context/TermContext.jsx';

const AnnouncementsManager = () => {
  const { isArchivedView } = useTerm();
  const [announcement, setAnnouncement] = useState({
    enabled: false,
    title: '',
    message: '',
    variant: 'info',
    show_on_login: false,
  });
  const [savingAnn, setSavingAnn] = useState(false);
  const [annError, setAnnError] = useState('');
  const [annSuccess, setAnnSuccess] = useState('');

  const cardClass =
    'rounded-2xl border border-border/60 bg-card p-5 sm:p-6 shadow-[0_1px_2px_rgba(0,0,0,0.03),0_8px_24px_rgba(0,0,0,0.03)] dark:shadow-none space-y-5';

  useEffect(() => {
    axios.get('/api/settings/announcement')
      .then((res) => { if (res.data) setAnnouncement((prev) => ({ ...prev, ...res.data })); })
      .catch((err) => console.error('Failed to fetch announcement:', err));
  }, []);

  const saveAnnouncement = async () => {
    setSavingAnn(true);
    setAnnError('');
    setAnnSuccess('');
    try {
      const res = await axios.put('/api/settings/announcement', announcement);
      setAnnouncement(res.data);
      setAnnSuccess('Announcement updated.');
      window.dispatchEvent(new Event('announcement:refresh'));
    } catch (err) {
      setAnnError(err?.response?.data?.error || 'Failed to save announcement.');
    } finally {
      setSavingAnn(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-muted-foreground mb-1">
          Communication
        </p>
        <h2 className="text-2xl font-semibold tracking-tight text-foreground">
          Announcements
        </h2>
      </div>

      {/* Section 1: Banner Configuration */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start pt-6 border-t border-border/60">
        <div>
          <h3 className="text-base font-semibold text-foreground">System Banner</h3>
          <p className="text-sm text-muted-foreground mt-1">
            Publish a site-wide notice for students and faculty, and optionally show it on the login page.
          </p>
        </div>
        <div className="lg:col-span-2">
          <Card className={cardClass}>
            <fieldset disabled={isArchivedView} className="space-y-5 disabled:opacity-60">
            <div className="flex flex-wrap gap-6">
              <label className="flex items-center gap-2 text-sm font-medium cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(announcement.enabled)}
                  onChange={(e) => setAnnouncement({ ...announcement, enabled: e.target.checked })}
                  className="h-4 w-4 accent-primary"
                />
                Enable Announcement Banner
              </label>
              <label className="flex items-center gap-2 text-sm font-medium cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(announcement.show_on_login)}
                  onChange={(e) => setAnnouncement({ ...announcement, show_on_login: e.target.checked })}
                  className="h-4 w-4 accent-primary"
                />
                Also Show on Login Page
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <Label className="text-xs font-medium text-muted-foreground mb-1.5 block">Title</Label>
                <Input
                  className="rounded-xl"
                  value={announcement.title}
                  onChange={(e) => setAnnouncement({ ...announcement, title: e.target.value })}
                  placeholder="e.g. Clearance Deadline"
                />
              </div>
              <div>
                <Label className="text-xs font-medium text-muted-foreground mb-1.5 block">Style</Label>
                <Select
                  disabled={isArchivedView}
                  value={announcement.variant || 'info'}
                  onValueChange={(v) => setAnnouncement({ ...announcement, variant: v })}
                >
                  <SelectTrigger className="rounded-xl">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="info">Info (Primary)</SelectItem>
                    <SelectItem value="warning">Warning (Amber)</SelectItem>
                    <SelectItem value="success">Success (Emerald)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div>
              <Label className="text-xs font-medium text-muted-foreground mb-1.5 block">Message</Label>
              <textarea
                rows="3"
                value={announcement.message}
                onChange={(e) => setAnnouncement({ ...announcement, message: e.target.value })}
                placeholder="Enter announcement text..."
                className="w-full border border-input bg-background text-foreground rounded-xl px-3 py-2 text-sm disabled:cursor-not-allowed"
              />
            </div>
            </fieldset>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <div className="text-xs">
                {annError && <span className="text-destructive">{annError}</span>}
                {annSuccess && (
                  <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-medium">
                    <Check className="w-3.5 h-3.5" /> {annSuccess}
                  </span>
                )}
              </div>
              <Button onClick={saveAnnouncement} disabled={savingAnn || isArchivedView} size="sm" className="rounded-full px-5">
                {savingAnn ? 'Saving...' : 'Save Announcement'}
              </Button>
            </div>
          </Card>
        </div>
      </div>

      {/* Section 2: Live Preview */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start pt-6 border-t border-border/60">
        <div>
          <h3 className="text-base font-semibold text-foreground">Live Preview</h3>
          <p className="text-sm text-muted-foreground mt-1">
            Preview how the banner appears across the app when enabled.
          </p>
        </div>
        <div className="lg:col-span-2">
          <Card className={cardClass}>
            {announcement.enabled && (announcement.title || announcement.message) ? (
              <AnnouncementBanner announcement={announcement} />
            ) : (
              <p className="text-sm text-muted-foreground">
                Enable the banner and add a title or message to preview it here.
              </p>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
};

export default AnnouncementsManager;
