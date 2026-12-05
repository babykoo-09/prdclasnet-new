import { Button as ButtonPrimitive } from "@base-ui/react/button"
import { cva, type VariantProps } from "class-variance-authority"

import { cn } from "@/lib/utils"

const buttonVariants = cva(
  "group/button inline-flex shrink-0 items-center justify-center rounded-none border-2 border-transparent bg-clip-padding font-bold uppercase tracking-[0.06em] whitespace-nowrap transition-colors outline-none select-none focus-visible:shadow-[0_0_0_2px_#fffcf6,0_0_0_4px_#003049] disabled:pointer-events-none disabled:opacity-35 aria-invalid:border-brick_red [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        default:
          "bg-deep_space_blue text-papaya_whip-900 border-deep_space_blue hover:bg-brick_red hover:border-brick_red active:bg-molten_lava active:border-molten_lava",
        outline:
          "border-deep_space_blue bg-transparent text-deep_space_blue hover:bg-deep_space_blue hover:text-papaya_whip-900 active:bg-deep_space_blue-300",
        secondary:
          "border-deep_space_blue bg-papaya_whip-700 text-deep_space_blue hover:bg-deep_space_blue hover:text-papaya_whip-900",
        ghost:
          "border-transparent bg-transparent text-deep_space_blue hover:text-brick_red active:text-molten_lava",
        destructive:
          "bg-brick_red text-papaya_whip-900 border-brick_red hover:bg-molten_lava hover:border-molten_lava active:bg-molten_lava-300 active:border-molten_lava-300",
        link: "border-transparent text-deep_space_blue underline-offset-4 hover:underline hover:text-brick_red",
      },
      size: {
        default: "h-10 gap-2 px-6 py-2.5 text-xs sm:text-sm",
        xs: "h-7 gap-1 px-3 text-[11px]",
        sm: "h-8 gap-1.5 px-4 py-1.5 text-xs",
        lg: "h-12 gap-2 px-8 py-3.5 text-sm sm:text-base",
        icon: "size-9 p-0",
        "icon-xs": "size-7 p-0 [&_svg:not([class*='size-'])]:size-3.5",
        "icon-sm": "size-8 p-0",
        "icon-lg": "size-10 p-0",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)

function Button({
  className,
  variant = "default",
  size = "default",
  ...props
}: ButtonPrimitive.Props & VariantProps<typeof buttonVariants>) {
  return (
    <ButtonPrimitive
      data-slot="button"
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  )
}

export { Button, buttonVariants }
