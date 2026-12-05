import { mergeProps } from "@base-ui/react/merge-props"
import { useRender } from "@base-ui/react/use-render"
import { cva, type VariantProps } from "class-variance-authority"

import { cn } from "@/lib/utils"

const badgeVariants = cva(
  "group/badge inline-flex h-5 w-fit shrink-0 items-center justify-center gap-1 overflow-hidden rounded-none border-2 border-deep_space_blue px-2 py-0.5 text-[11px] font-bold uppercase tracking-[0.06em] whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:shadow-[0_0_0_2px_#fffcf6,0_0_0_4px_#003049] [&>svg]:pointer-events-none [&>svg]:size-3!",
  {
    variants: {
      variant: {
        default: "bg-deep_space_blue text-papaya_whip-900 border-deep_space_blue",
        secondary:
          "bg-papaya_whip-700 text-deep_space_blue border-steel_blue-700",
        destructive:
          "bg-brick_red-900/40 text-brick_red border-brick_red",
        outline:
          "border-deep_space_blue bg-papaya_whip-900 text-deep_space_blue",
        ghost:
          "border-transparent hover:bg-papaya_whip-700 text-deep_space_blue",
        link: "border-transparent text-deep_space_blue underline-offset-4 hover:underline",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  }
)

function Badge({
  className,
  variant = "default",
  render,
  ...props
}: useRender.ComponentProps<"span"> & VariantProps<typeof badgeVariants>) {
  return useRender({
    defaultTagName: "span",
    props: mergeProps<"span">(
      {
        className: cn(badgeVariants({ variant }), className),
      },
      props
    ),
    render,
    state: {
      slot: "badge",
      variant,
    },
  })
}

export { Badge, badgeVariants }
