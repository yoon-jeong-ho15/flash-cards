/**
 * Imperative replacement for window.alert / window.confirm.
 * <DialogHost /> (mounted once at the app root) renders whatever is requested here.
 */
export interface DialogRequest {
  id: number;
  kind: 'alert' | 'confirm';
  title: string;
  message: string;
  confirmText: string;
  cancelText: string;
  isDanger: boolean;
  resolve: (value: boolean) => void;
}

type Options = {
  title?: string;
  confirmText?: string;
  cancelText?: string;
  isDanger?: boolean;
};

let nextId = 1;
let queue: DialogRequest[] = [];
const listeners = new Set<() => void>();

const emit = () => listeners.forEach((listener) => listener());

export const subscribeDialogs = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

export const getActiveDialog = (): DialogRequest | undefined => queue[0];

export const settleDialog = (id: number, value: boolean) => {
  const request = queue.find((item) => item.id === id);
  if (!request) return;
  queue = queue.filter((item) => item.id !== id);
  request.resolve(value);
  emit();
};

const open = (
  kind: DialogRequest['kind'],
  message: string,
  options: Options
): Promise<boolean> =>
  new Promise((resolve) => {
    queue = [
      ...queue,
      {
        id: nextId++,
        kind,
        message,
        title: options.title ?? (kind === 'alert' ? '알림' : '확인해 주세요'),
        confirmText: options.confirmText ?? '확인',
        cancelText: options.cancelText ?? '취소',
        isDanger: options.isDanger ?? false,
        resolve,
      },
    ];
    emit();
  });

export const showAlert = (message: string, options: Options = {}): Promise<void> =>
  open('alert', message, options).then(() => undefined);

export const showConfirm = (message: string, options: Options = {}): Promise<boolean> =>
  open('confirm', message, options);
