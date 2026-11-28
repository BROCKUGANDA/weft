'use client';

import { useState } from 'react';
import { Glyph } from '@/components/glyph/Glyph';
import { Button } from '@/components/ui/Button';
import { Dialog, DialogBody, DialogFooter, DialogHeader } from '@/components/ui/Dialog';
import { Input, Textarea } from '@/components/ui/Field';
import { useEmergencyStop, useEmergencyStopRelease } from '@/lib/api/queries';
import { useSession } from '@/lib/auth/session-context';
import { useToast } from '@/components/ui/Toast';
import { isApiError } from '@/lib/api/client';
import type { OrganizationPolicy } from '@weft/shared-types';

const CONFIRM_WORD = 'HALT';

/**
 * Emergency stop with a DELIBERATE confirmation surface: the owner must type
 * HALT and give a reason; the button is inert without owner role. Release is a
 * separate action, also owner-only, and both land in the audit trail.
 */
export function EmergencyStopButton({ policy }: { policy: OrganizationPolicy }) {
  const { can, role } = useSession();
  const { showToast } = useToast();
  const emergencyStop = useEmergencyStop();
  const release = useEmergencyStopRelease();
  const [open, setOpen] = useState(false);
  const [confirmation, setConfirmation] = useState('');
  const [reason, setReason] = useState('');
  const [confirmationError, setConfirmationError] = useState<string | undefined>();

  const active = policy.emergencyStop.active;
  const ownerAllowed = can('owner');

  const confirmStop = async () => {
    if (confirmation.trim() !== CONFIRM_WORD) {
      setConfirmationError(`Type ${CONFIRM_WORD} exactly to confirm`);
      return;
    }
    if (reason.trim().length < 10) {
      setConfirmationError(undefined);
      return;
    }
    try {
      await emergencyStop.mutateAsync({ reason: reason.trim() });
      setOpen(false);
      setConfirmation('');
      setReason('');
      setConfirmationError(undefined);
      showToast({ title: 'Emergency stop engaged', description: 'All execution is halted organization-wide.', tone: 'warning' });
    } catch (error) {
      showToast({
        title: 'Emergency stop failed',
        correlationId: isApiError(error) ? error.correlationId : undefined,
        tone: 'error',
      });
    }
  };

  const confirmRelease = async () => {
    try {
      await release.mutateAsync();
      showToast({ title: 'Emergency stop released', description: 'Execution may resume within policy.', tone: 'success' });
    } catch (error) {
      showToast({
        title: 'Release failed',
        correlationId: isApiError(error) ? error.correlationId : undefined,
        tone: 'error',
      });
    }
  };

  return (
    <div
      className={`rounded-lg border p-4 ${
        active ? 'border-critical/60 bg-critical/10' : 'border-border bg-surface'
      }`}
      data-testid="emergency-stop"
    >
      <div className="flex flex-wrap items-start gap-3">
        <span
          className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-lg ${
            active ? 'bg-critical/20 text-critical' : 'bg-surface-raised text-critical'
          }`}
        >
          <Glyph name={active ? 'governance/restricted' : 'governance/lock'} size={22} />
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="type-heading-3 text-text-primary">
            Emergency stop {active ? 'is ACTIVE' : 'is available'}
          </h3>
          <p className="type-body-small text-text-secondary">
            {active
              ? `Engaged ${policy.emergencyStop.activatedAt ? `at ${new Date(policy.emergencyStop.activatedAt).toLocaleString()}` : ''} by ${policy.emergencyStop.activatedBy ?? 'an owner'} — ${policy.emergencyStop.reason ?? 'no reason recorded'}.`
              : 'Halts ALL execution in this organization immediately: runs pause, tool calls are denied, approvals gate everything. Release is separate and audited.'}
          </p>
        </div>
        {active ? (
          <Button
            variant="primary"
            glyph="states/active"
            loading={release.isPending}
            disabled={!ownerAllowed}
            title={ownerAllowed ? undefined : `Release requires owner (you are ${role ?? 'signed out'})`}
            onClick={() => void confirmRelease()}
          >
            Release stop
          </Button>
        ) : (
          <Button
            variant="destructive"
            glyph="governance/restricted"
            disabled={!ownerAllowed}
            title={ownerAllowed ? undefined : `Emergency stop requires owner (you are ${role ?? 'signed out'})`}
            onClick={() => setOpen(true)}
            data-testid="engage-emergency-stop"
          >
            Engage emergency stop
          </Button>
        )}
      </div>

      <Dialog open={open} onClose={() => setOpen(false)} labelledBy="estop-title">
        <DialogHeader title="Engage the emergency stop" titleId="estop-title" onClose={() => setOpen(false)} />
        <DialogBody>
          <div className="flex flex-col gap-4">
            <p className="type-body text-text-primary">
              This halts every run, tool call and scheduled task in the organization. The stop stays
              engaged until an owner releases it — every step is audited.
            </p>
            <Input
              label={`Type "${CONFIRM_WORD}" to confirm`}
              value={confirmation}
              onChange={(e) => {
                setConfirmation(e.target.value);
                setConfirmationError(undefined);
              }}
              error={confirmationError}
              required
            />
            <Textarea
              label="Reason (recorded in the audit trail)"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              hint="Minimum 10 characters."
              required
            />
          </div>
        </DialogBody>
        <DialogFooter>
          <Button variant="ghost" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button
            variant="destructive"
            glyph="governance/restricted"
            loading={emergencyStop.isPending}
            disabled={confirmation.trim() !== CONFIRM_WORD || reason.trim().length < 10}
            onClick={() => void confirmStop()}
          >
            Halt everything
          </Button>
        </DialogFooter>
      </Dialog>
    </div>
  );
}
