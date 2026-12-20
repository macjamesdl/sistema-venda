import type { Variants, Transition } from 'motion/react';

export const EASE_OUT_EXPO = [0.22, 1, 0.36, 1] as const;

export const BENTO_TRANSITION: Transition = {
  duration: 0.32,
  ease: EASE_OUT_EXPO,
};

export const PILL_SPRING: Transition = {
  type: 'spring',
  stiffness: 420,
  damping: 34,
  mass: 0.8,
};

export const bentoContainerVariants: Variants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: {
      staggerChildren: 0.05,
      delayChildren: 0.02,
    },
  },
};

export const bentoItemVariants: Variants = {
  hidden: { opacity: 0, y: 12 },
  visible: {
    opacity: 1,
    y: 0,
    transition: {
      duration: 0.32,
      ease: EASE_OUT_EXPO,
    },
  },
};
