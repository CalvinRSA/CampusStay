import { useId, useState, type ComponentPropsWithoutRef } from 'react';

interface PasswordInputProps extends Omit<ComponentPropsWithoutRef<'input'>, 'type'> {
  label: string;
}

export default function PasswordInput({ label, id, className, ...input }: PasswordInputProps) {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const [visible, setVisible] = useState(false);

  return (
    <div>
      <label htmlFor={inputId} className="mb-2 block text-sm font-medium text-gray-700">{label}</label>
      <div className="relative">
        <input
          {...input}
          id={inputId}
          type={visible ? 'text' : 'password'}
          className={`${className ?? 'w-full rounded-lg border border-gray-300 px-4 py-3 focus:ring-2 focus:ring-orange-500'} pr-20`}
        />
        <button
          type="button"
          aria-controls={inputId}
          aria-label={`${visible ? 'Hide' : 'Show'} ${label.toLowerCase()}`}
          onClick={() => setVisible(value => !value)}
          className="absolute inset-y-0 right-1 rounded px-3 text-sm font-semibold text-orange-800 focus-visible:outline focus-visible:outline-2"
        >
          {visible ? 'Hide' : 'Show'}
        </button>
      </div>
    </div>
  );
}
