/**
 * Toast Notification Hook
 */

import { create } from 'zustand';
import React from 'react';

interface Toast {
  id: string;
  type: 'success' | 'error' | 'info';
  message: string;
  duration?: number;
}

interface ToastState {
  toasts: Toast[];
  addToast: (toast: Omit<Toast, 'id'>) => void;
  removeToast: (id: string) => void;
}

export const useToastStore = create<ToastState>((set) => ({
  toasts: [],
  addToast: (toast) => set(state => ({
    toasts: [...state.toasts, { ...toast, id: `toast_${Date.now()}_${Math.random().toString(36).slice(2)}` }],
  })),
  removeToast: (id) => set(state => ({
    toasts: state.toasts.filter(t => t.id !== id),
  })),
}));

export function useToast() {
  const { toasts, removeToast } = useToastStore();
  return { toasts, removeToast };
}

export function ToastContainer({ toasts, onRemove }: { toasts: Toast[]; onRemove: (id: string) => void }) {
  return (
    <div className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 pointer-events-none">
      {toasts.map(toast => (
        <ToastItem key={toast.id} toast={toast} onRemove={onRemove} />
      ))}
    </div>
  );
}

function ToastItem({ toast, onRemove }: { toast: Toast; onRemove: (id: string) => void }) {
  React.useEffect(() => {
    const timer = setTimeout(() => onRemove(toast.id), toast.duration ?? 4000);
    return () => clearTimeout(timer);
  }, [toast.id, toast.duration, onRemove]);

  const icons = {
    success: '✅',
    error: '❌',
    info: 'ℹ️',
  };

  const classes = {
    success: 'toast toast-success',
    error: 'toast toast-error',
    info: 'toast toast-info',
  };

  return (
    <div className={`${classes[toast.type]} pointer-events-auto`}>
      <span>{icons[toast.type]}</span>
      <span className="flex-1">{toast.message}</span>
      <button onClick={() => onRemove(toast.id)} className="text-current opacity-60 hover:opacity-100">
        ✕
      </button>
    </div>
  );
}

// Helper functions
export function showSuccess(message: string, duration?: number) {
  useToastStore.getState().addToast({ type: 'success', message, duration });
}

export function showError(message: string, duration?: number) {
  useToastStore.getState().addToast({ type: 'error', message, duration });
}

export function showInfo(message: string, duration?: number) {
  useToastStore.getState().addToast({ type: 'info', message, duration });
}