import React, { useSyncExternalStore } from 'react';
import { AlertTriangle, HelpCircle, Info } from 'lucide-react';
import { Modal } from './Modal';
import { Button } from './Button';
import { getActiveDialog, settleDialog, subscribeDialogs } from '../../lib/dialog';

/** Renders alerts/confirms requested through lib/dialog. Mount once near the app root. */
export const DialogHost: React.FC = () => {
  const request = useSyncExternalStore(subscribeDialogs, getActiveDialog, getActiveDialog);
  if (!request) return null;

  const isAlert = request.kind === 'alert';
  const cancel = () => settleDialog(request.id, false);
  const confirm = () => settleDialog(request.id, true);

  const icon = request.isDanger ? (
    <AlertTriangle className="w-5 h-5 text-destructive" />
  ) : isAlert ? (
    <Info className="w-5 h-5 text-primary" />
  ) : (
    <HelpCircle className="w-5 h-5 text-primary" />
  );

  return (
    <Modal
      key={request.id}
      isOpen
      onClose={isAlert ? confirm : cancel}
      title={request.title}
      icon={icon}
      maxWidth="sm"
    >
      <div className="space-y-4">
        <p className="text-sm text-muted-foreground leading-relaxed whitespace-pre-line">
          {request.message}
        </p>
        <div className={isAlert ? 'pt-2' : 'grid grid-cols-2 gap-2 pt-2'}>
          {!isAlert && (
            <Button variant="secondary" onClick={cancel}>
              {request.cancelText}
            </Button>
          )}
          <Button
            className={isAlert ? 'w-full' : undefined}
            variant={request.isDanger ? 'destructive' : 'default'}
            onClick={confirm}
          >
            {request.confirmText}
          </Button>
        </div>
      </div>
    </Modal>
  );
};
