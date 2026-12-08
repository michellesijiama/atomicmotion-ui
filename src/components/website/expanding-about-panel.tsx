"use client";

import { motion } from "framer-motion";
import type { ReactNode } from "react";

import { DesignerCreditLink } from "@/components/website/designer-credit-link";
import { actionGhostClass } from "@/components/website/styles";
import { EASE_OUT_EXPO } from "@/lib/motion";

const panelTransition = {
  duration: 0.56,
  ease: EASE_OUT_EXPO,
} as const;

type ExpandingAboutPanelProps = {
  id?: string;
  open: boolean;
  onClose: () => void;
  footer?: ReactNode;
  children: ReactNode;
};

export function ExpandingAboutPanel({
  id,
  open,
  onClose,
  footer,
  children,
}: ExpandingAboutPanelProps) {
  return (
    <motion.div
      id={id}
      initial={false}
      animate={{
        height: open ? 560 : 56,
        opacity: open ? 1 : 0,
      }}
      transition={panelTransition}
      className="fixed inset-x-3 top-3 z-40 max-h-[calc(100dvh-24px)] overflow-hidden rounded-[20px] border border-black/[0.08] bg-[var(--am-panel-bg)] backdrop-blur-[32px] backdrop-saturate-150 sm:inset-x-4 sm:top-4 sm:max-h-[calc(100dvh-32px)]"
      aria-hidden={!open}
      inert={!open}
      style={{ pointerEvents: open ? "auto" : "none" }}
    >
      <motion.div
        initial={false}
        animate={{
          opacity: open ? 1 : 0,
          y: open ? 0 : 18,
        }}
        transition={{
          duration: open ? 0.42 : 0.16,
          delay: open ? 0.12 : 0,
          ease: EASE_OUT_EXPO,
        }}
        className="flex h-full flex-col overflow-hidden px-5 pb-5 pt-40 sm:px-8 sm:pb-6 sm:pt-32"
      >
        <div className="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto overscroll-contain">
          <div className="shrink-0 max-w-4xl break-words text-title text-[var(--jitter-ink)] sm:text-[28px] sm:leading-[1.25]">
            {children}
          </div>

          <div className="mt-auto flex shrink-0 flex-wrap items-end justify-between gap-4 sm:gap-6 text-body text-[var(--jitter-gray-800)]">
            {footer ?? <DesignerCreditLink />}
            <button type="button" onClick={onClose} className={actionGhostClass}>
              Close
            </button>
          </div>
        </div>
      </motion.div>
    </motion.div>
  );
}
