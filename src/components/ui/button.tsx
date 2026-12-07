import type { ComponentProps } from 'react';

import { cn } from '@lib/utils';
import { cva, type VariantProps } from 'class-variance-authority';
import { Slot } from 'radix-ui';

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-md text-sm font-medium transition-all cursor-pointer disabled:cursor-not-allowed disabled:opacity-50 [&_svg]:pointer-events-none [&_svg:not([class*='size-'])]:size-4 shrink-0 [&_svg]:shrink-0 outline-none focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px] aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 aria-invalid:border-destructive",
  {
    variants: {
      variant: {
        default: 'bg-primary text-primary-foreground hover:bg-primary-hover',
        destructive:
          'bg-destructive text-white hover:bg-destructive/90 focus-visible:ring-destructive/20 dark:focus-visible:ring-destructive/40 dark:bg-destructive/60',
        outline:
          'border bg-background shadow-xs hover:bg-accent hover:text-accent-foreground dark:bg-input/30 dark:border-input dark:hover:bg-input/50',
        secondary:
          'bg-secondary text-secondary-foreground hover:bg-secondary/80',
        ghost:
          'hover:bg-accent hover:text-accent-foreground dark:hover:bg-accent/50',
        link: 'text-primary underline-offset-4 hover:underline',
      },
      // Touch approach: desktop density is unchanged (coarse-pointer media
      // query does not match a mouse), while every size grows to at least
      // 44px (min-h-11 / size-11) on coarse pointers (phones/tablets).
      size: {
        default:
          'h-9 px-4 py-2 has-[>svg]:px-3 [@media(pointer:coarse)]:min-h-11',
        xs: "h-6 gap-1 rounded-md px-2 text-xs has-[>svg]:px-1.5 [@media(pointer:coarse)]:min-h-11 [&_svg:not([class*='size-'])]:size-3",
        sm: 'h-8 rounded-md gap-1.5 px-3 has-[>svg]:px-2.5 [@media(pointer:coarse)]:min-h-11',
        lg: 'h-10 rounded-md px-6 has-[>svg]:px-4 [@media(pointer:coarse)]:min-h-11',
        icon: 'size-9 [@media(pointer:coarse)]:size-11',
        'icon-xs':
          "size-6 rounded-md [@media(pointer:coarse)]:size-11 [&_svg:not([class*='size-'])]:size-3",
        'icon-sm': 'size-8 [@media(pointer:coarse)]:size-11',
        'icon-lg': 'size-10 [@media(pointer:coarse)]:size-11',
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'default',
    },
  },
);

const Button = ({
  className,
  variant = 'default',
  size = 'default',
  asChild = false,
  ...props
}: ComponentProps<'button'> &
  VariantProps<typeof buttonVariants> & {
    asChild?: boolean;
  }) => {
  const Comp = asChild ? Slot.Root : 'button';

  return (
    <Comp
      className={cn(buttonVariants({ variant, size, className }))}
      data-size={size}
      data-slot={'button'}
      data-variant={variant}
      {...props}
    />
  );
};

export { Button };
