import * as React from "react"
import { Input as InputPrimitive } from "@base-ui/react/input"

import { cn } from "@/lib/utils"

function Input({ className, type, ...props }: React.ComponentProps<"input">) {
  return (
    <InputPrimitive
      type={type}
      data-slot="input"
      className={cn(
        "h-11 w-full min-w-0 rounded-none border-2 border-steel_blue-700 bg-papaya_whip-900 px-3.5 py-2 text-sm text-deep_space_blue transition-colors outline-none file:inline-flex file:h-6 file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-deep_space_blue placeholder:text-steel_blue-500 focus-visible:border-deep_space_blue focus-visible:shadow-[0_0_0_2px_#fffcf6,0_0_0_4px_#003049] disabled:pointer-events-none disabled:cursor-not-allowed disabled:bg-papaya_whip-700 disabled:opacity-50 aria-invalid:border-brick_red",
        className
      )}
      {...props}
    />
  )
}

export { Input }
