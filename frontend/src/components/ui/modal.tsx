/**
 * Shared dialog for the contact, event and delete forms.
 */

import { useId, useLayoutEffect, useRef, type KeyboardEvent, type ReactNode, type RefObject, type SyntheticEvent } from 'react';
import { motion, AnimatePresence, useIsPresent } from 'framer-motion';
import { X } from 'lucide-react';
import { cn } from '@/lib/utils';

interface ModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  maxWidth?: string;
  /** Where to return if the action removed the opener. */
  fallbackFocusRef?: RefObject<HTMLElement | null>;
}

// showModal makes the page inert, but Tab at either end can still reach browser chrome.
function wrapTab(event: KeyboardEvent<HTMLDialogElement>) {
  const dialog = event.currentTarget;
  const controls = Array.from(dialog.querySelectorAll<HTMLElement>(
    'button, input, select, textarea, a[href], [tabindex]'
  )).filter(el =>
    el.tabIndex >= 0 &&
    !el.matches(':disabled, input[type="hidden"]') &&
    !el.closest('[hidden], [inert]') &&
    el.checkVisibility?.({ checkVisibilityCSS: true }) !== false
  );
  const first = controls[0];
  const last = controls[controls.length - 1];

  if (event.target === dialog || event.target === (event.shiftKey ? first : last)) {
    event.preventDefault();
    (event.shiftKey ? last : first)?.focus();
  }
}

export function Modal({ isOpen, ...props }: ModalProps) {
  return (
    <AnimatePresence>
      {isOpen && <ModalContent {...props} />}
    </AnimatePresence>
  );
}

function ModalContent({
  onClose, title, children, maxWidth = 'max-w-lg', fallbackFocusRef,
}: Omit<ModalProps, 'isOpen'>) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const isPresent = useIsPresent();

  // Stay modal until AnimatePresence finishes the exit, even when onClose changes mid-save.
  useLayoutEffect(() => {
    const dialog = dialogRef.current!;
    const opener = document.activeElement;
    const fallback = fallbackFocusRef?.current ?? opener?.closest('dialog');
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    // React's autoFocus runs before the native dialog opens.
    const initial = dialog.querySelector<HTMLElement>('[data-autofocus]') ?? dialog.querySelector('button')!;
    initial.autofocus = true;
    dialog.showModal();

    return () => {
      dialog.close();
      // Only the outer dialog owns the scroll lock.
      if (overflow !== 'hidden') document.body.style.overflow = overflow;
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
      if (document.activeElement === document.body || dialog.contains(document.activeElement)) {
        fallback?.focus();
      }
    };
  }, [fallbackFocusRef]);

  useLayoutEffect(() => {
    // Chrome can still send Enter to the old button until it processes inert.
    const dialog = dialogRef.current!;
    if (!isPresent) {
      dialog.focus();
    } else if (document.activeElement === dialog) {
      // Reopened before the exit finished, without a fresh showModal().
      dialog.querySelector<HTMLElement>('[autofocus]')?.focus();
    }
  }, [isPresent]);

  useLayoutEffect(() => {
    // Move focus before disabling the submit button sends subsequent keys to the page.
    const active = document.activeElement;
    if (active?.matches(':disabled') && active.closest('dialog') === dialogRef.current) {
      dialogRef.current?.focus();
    }
  });

  function requestClose(event: SyntheticEvent<HTMLDialogElement>) {
    event.preventDefault();
    event.stopPropagation();
    if (isPresent) onClose();
  }

  return (
    <dialog
      ref={dialogRef}
      className="fixed inset-0 !m-0 h-full w-full max-h-none max-w-none bg-transparent p-4 text-inherit backdrop:bg-transparent open:flex items-center justify-center"
      aria-labelledby={titleId}
      onKeyDown={event => {
        if (event.defaultPrevented || event.nativeEvent.isComposing) return;
        // Chrome can make a second cancel event non-cancelable during a save.
        if (event.key === 'Escape') requestClose(event);
        if (event.key === 'Tab') wrapTab(event);
      }}
      onCancel={requestClose}
      style={{ pointerEvents: isPresent ? 'auto' : 'none' }}
    >
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="absolute inset-0 bg-abyss/80 backdrop-blur-sm"
        aria-hidden="true"
      />
      <motion.div
        initial={{ opacity: 0, scale: 0.95, y: 20 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.95, y: 20 }}
        transition={{ duration: 0.2 }}
        inert={!isPresent}
        className={cn('w-full rounded-2xl glass-card p-6 max-h-[85vh] overflow-y-auto', maxWidth)}
      >
        <div className="flex items-center justify-between mb-6">
          <h2 id={titleId} className="text-xl font-display font-bold text-starlight">
            {title}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg hover:bg-white/10 transition-colors"
            aria-label="Close modal"
          >
            <X className="w-5 h-5 text-moon-dust" />
          </button>
        </div>
        {children}
      </motion.div>
    </dialog>
  );
}
