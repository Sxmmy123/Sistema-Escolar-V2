import {forwardRef, type ComponentPropsWithoutRef} from "react";
import { Slot } from "@radix-ui/react-slot";
import clsx from "clsx";

// Variante local del patrón Button de shadcn/ui (Radix Slot + Tailwind).
type Props = ComponentPropsWithoutRef<"button"> & {
  variant?: "default" | "outline" | "ghost";
  asChild?: boolean;
};
export const Button = forwardRef<HTMLButtonElement, Props>(
  ({variant="default", asChild, className, ...props},ref)=>{
    const Component = asChild ? Slot : "button";
    return <Component ref={ref} {...props} className={clsx(
      "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition-colors focus-visible:outline-offset-4 disabled:pointer-events-none disabled:opacity-50 [&_svg]:shrink-0",
      variant==="default" && "bg-school-green text-white hover:brightness-95",
      variant==="outline" && "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50",
      variant==="ghost" && "text-school-green hover:bg-school-green/5", className
    )}/>;
  });
Button.displayName="Button";

