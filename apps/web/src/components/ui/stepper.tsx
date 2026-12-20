'use client';

import { CheckIcon } from 'lucide-react';
import * as React from 'react';
import { cn } from '@/lib/utils';

type StepState = 'completed' | 'active' | 'inactive';
type Orientation = 'horizontal' | 'vertical';

type StepperContextValue = {
  value: number;
  onValueChange?: (step: number) => void;
  orientation: Orientation;
};

const StepperContext = React.createContext<StepperContextValue | null>(null);

type StepperItemContextValue = {
  step: number;
  state: StepState;
  disabled: boolean;
};

const StepperItemContext = React.createContext<StepperItemContextValue | null>(
  null,
);

function useStepper() {
  const context = React.useContext(StepperContext);
  if (!context) throw new Error('Stepper parts must be used within <Stepper>.');
  return context;
}

function useStepperItem() {
  const context = React.useContext(StepperItemContext);
  if (!context) {
    throw new Error('Stepper item parts must be used within <StepperItem>.');
  }
  return context;
}

export function Stepper({
  value: valueProp,
  defaultValue = 1,
  onValueChange,
  orientation = 'horizontal',
  className,
  ...props
}: Omit<React.ComponentProps<'ol'>, 'defaultValue'> & {
  value?: number;
  defaultValue?: number;
  onValueChange?: (step: number) => void;
  orientation?: Orientation;
}): React.ReactElement {
  const [internalValue, setInternalValue] = React.useState(defaultValue);
  const value = valueProp ?? internalValue;

  const handleValueChange = (step: number) => {
    if (valueProp === undefined) setInternalValue(step);
    onValueChange?.(step);
  };

  return (
    <StepperContext.Provider
      value={{ onValueChange: handleValueChange, orientation, value }}
    >
      <ol
        className={cn(
          'group/stepper flex w-full',
          orientation === 'horizontal' ? 'items-start' : 'flex-col',
          className,
        )}
        data-orientation={orientation}
        data-slot="stepper"
        {...props}
      />
    </StepperContext.Provider>
  );
}

export function StepperItem({
  step,
  completed,
  disabled = false,
  className,
  ...props
}: React.ComponentProps<'li'> & {
  step: number;
  completed?: boolean;
  disabled?: boolean;
}): React.ReactElement {
  const { value, orientation } = useStepper();
  const state: StepState =
    completed || step < value
      ? 'completed'
      : step === value
        ? 'active'
        : 'inactive';

  return (
    <StepperItemContext.Provider value={{ disabled, state, step }}>
      <li
        aria-current={state === 'active' ? 'step' : undefined}
        className={cn(
          'group/step relative flex [&:not(:last-child)]:flex-1',
          orientation === 'horizontal'
            ? 'flex-row items-start'
            : 'flex-col items-stretch',
          className,
        )}
        data-disabled={disabled || undefined}
        data-slot="stepper-item"
        data-state={state}
        {...props}
      />
    </StepperItemContext.Provider>
  );
}

export function StepperTrigger({
  className,
  onClick,
  ...props
}: React.ComponentProps<'button'>): React.ReactElement {
  const { onValueChange, orientation } = useStepper();
  const { step, disabled } = useStepperItem();

  return (
    <button
      className={cn(
        'flex max-w-[140px] shrink-0 cursor-pointer gap-2 rounded-lg text-start outline-none focus-visible:ring-2 focus-visible:ring-[#E2136E] disabled:cursor-default disabled:opacity-60 lg:max-w-[165px]',
        orientation === 'horizontal'
          ? 'flex-col items-center text-center'
          : 'items-start',
        className,
      )}
      data-slot="stepper-trigger"
      disabled={disabled}
      onClick={(e) => {
        onClick?.(e);
        if (!e.defaultPrevented) onValueChange?.(step);
      }}
      type="button"
      {...props}
    />
  );
}

export function StepperIndicator({
  className,
  children,
  ...props
}: React.ComponentProps<'span'>): React.ReactElement {
  const { step, state } = useStepperItem();

  return (
    <span
      className={cn(
        'relative flex size-8 shrink-0 items-center justify-center rounded-full border border-slate-300 bg-white text-xs font-semibold tabular-nums text-slate-500 transition-all',
        'group-data-[state=active]/step:border-[#E2136E] group-data-[state=active]/step:text-[#E2136E] group-data-[state=active]/step:ring-4 group-data-[state=active]/step:ring-[#E2136E]/15',
        'group-data-[state=completed]/step:border-[#E2136E] group-data-[state=completed]/step:bg-[#E2136E] group-data-[state=completed]/step:text-white',
        className,
      )}
      data-slot="stepper-indicator"
      {...props}
    >
      {children ??
        (state === 'completed' ? (
          <CheckIcon aria-hidden="true" className="size-4" />
        ) : (
          step
        ))}
    </span>
  );
}

export function StepperTitle({
  className,
  ...props
}: React.ComponentProps<'span'>): React.ReactElement {
  return (
    <span
      className={cn(
        'hidden text-xs font-semibold text-slate-400 sm:block group-data-[state=active]/step:text-slate-900 group-data-[state=completed]/step:text-slate-900',
        className,
      )}
      data-slot="stepper-title"
      {...props}
    />
  );
}

export function StepperDescription({
  className,
  ...props
}: React.ComponentProps<'span'>): React.ReactElement {
  return (
    <span
      className={cn('hidden text-[11px] leading-tight text-slate-400 lg:block', className)}
      data-slot="stepper-description"
      {...props}
    />
  );
}

export function StepperSeparator({
  className,
  ...props
}: React.ComponentProps<'span'>): React.ReactElement {
  const { orientation } = useStepper();

  return (
    <span
      aria-hidden="true"
      className={cn(
        'bg-slate-200 transition-colors group-last/step:hidden group-data-[state=completed]/step:bg-[#E2136E]',
        orientation === 'horizontal'
          ? 'mx-2 mt-4 h-[2px] flex-1'
          : 'my-1 ms-4 min-h-6 w-[2px] flex-1',
        className,
      )}
      data-slot="stepper-separator"
      {...props}
    />
  );
}

export default Stepper;
