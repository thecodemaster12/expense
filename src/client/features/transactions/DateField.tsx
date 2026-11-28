import { addDays, todayDhaka } from '../../../shared/date.ts'
import { Chip } from '../../ui/Chip.tsx'
import { Field } from '../../ui/Field.tsx'
import { Input } from '../../ui/Input.tsx'

/** Today / Yesterday shortcuts + a date picker. Dates are Dhaka local. */
export function DateField({ value, error, onChange }: { value: string; error?: string; onChange: (date: string) => void }) {
  const today = todayDhaka()
  const yesterday = addDays(today, -1)
  return (
    <Field label="Date" error={error}>
      <div className="flex flex-wrap items-center gap-2">
        <Chip selected={value === today} onClick={() => onChange(today)}>
          Today
        </Chip>
        <Chip selected={value === yesterday} onClick={() => onChange(yesterday)}>
          Yesterday
        </Chip>
        <Input type="date" aria-label="Pick a date" value={value} onChange={(e) => onChange(e.target.value)} />
      </div>
    </Field>
  )
}
