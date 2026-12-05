import * as React from "react"

import { cn } from "@/lib/utils"

function Textarea({ className, ...props }: React.ComponentProps<"textarea">) {
  return (
    <textarea
      data-slot="textarea"
      className={cn(
        "flex field-sizing-content min-h-16 w-full rounded-none border-2 border-steel_blue-700 bg-papaya_whip-900 px-3.5 py-2.5 text-sm text-deep_space_blue transition-colors outline-none placeholder:text-steel_blue-500 focus-visible:border-deep_space_blue focus-visible:shadow-[0_0_0_2px_#fffcf6,0_0_0_4px_#003049] disabled:cursor-not-allowed disabled:bg-papaya_whip-700 disabled:opacity-50 aria-invalid:border-brick_red",
        className
      )}
      {...props}
    />
  )
}

export { Textarea }
