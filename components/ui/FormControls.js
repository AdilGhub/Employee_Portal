'use client';

export function FormInput({
  id,
  label,
  required = false,
  error = '',
  hint = '',
  className = '',
  ...props
}) {
  return (
    <div className={`field-group ${className}`.trim()}>
      {label && (
        <label htmlFor={id} className="ds-label">
          {label} {required && <span className="required">*</span>}
        </label>
      )}
      <input id={id} className="ds-input" aria-invalid={Boolean(error)} {...props} />
      {error && <span className="ds-field-error">{error}</span>}
      {!error && hint && <span className="ds-field-hint">{hint}</span>}
    </div>
  );
}

export function FormSelect({
  id,
  label,
  required = false,
  error = '',
  hint = '',
  options = [],
  placeholder = 'Select an option',
  className = '',
  ...props
}) {
  return (
    <div className={`field-group ${className}`.trim()}>
      {label && (
        <label htmlFor={id} className="ds-label">
          {label} {required && <span className="required">*</span>}
        </label>
      )}
      <select id={id} className="ds-select" aria-invalid={Boolean(error)} {...props}>
        {placeholder && <option value="">{placeholder}</option>}
        {options.map((opt) => (
          <option key={opt.value} value={opt.value}>
            {opt.label}
          </option>
        ))}
      </select>
      {error && <span className="ds-field-error">{error}</span>}
      {!error && hint && <span className="ds-field-hint">{hint}</span>}
    </div>
  );
}

export function FormTextarea({
  id,
  label,
  required = false,
  error = '',
  hint = '',
  className = '',
  ...props
}) {
  return (
    <div className={`field-group ${className}`.trim()}>
      {label && (
        <label htmlFor={id} className="ds-label">
          {label} {required && <span className="required">*</span>}
        </label>
      )}
      <textarea id={id} className="ds-input" aria-invalid={Boolean(error)} {...props} />
      {error && <span className="ds-field-error">{error}</span>}
      {!error && hint && <span className="ds-field-hint">{hint}</span>}
    </div>
  );
}
