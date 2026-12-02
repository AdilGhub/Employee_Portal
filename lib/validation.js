export const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const PHONE_REGEX = /^[+\d\s().-]{7,20}$/;
export const ALLOWED_GENDERS = ['Male', 'Female', 'Other', 'Prefer not to say'];
export const ALLOWED_STATUSES = ['Registered', 'Active'];

export function validateEmployeeInput(body) {
  const employeeId = String(body.employeeId || '').trim();
  const name = String(body.name || '').trim();
  const gender = String(body.gender || '').trim();
  const email = String(body.email || '').trim().toLowerCase();
  const phone = String(body.phone || '').trim();
  const department = String(body.department || '').trim();
  const address = String(body.address || '').trim();
  const status = String(body.status || 'Registered').trim();
  const password = String(body.password || '');

  if (!employeeId || employeeId.length > 32) {
    return { error: 'Employee ID is required and cannot exceed 32 characters.' };
  }
  if (!name || name.length > 100) {
    return { error: 'Full name is required and cannot exceed 100 characters.' };
  }
  if (!ALLOWED_GENDERS.includes(gender)) {
    return { error: 'Please select a valid gender.' };
  }
  if (!EMAIL_REGEX.test(email)) {
    return { error: 'Please enter a valid email address.' };
  }
  if (!PHONE_REGEX.test(phone)) {
    return { error: 'Please enter a valid mobile number.' };
  }
  if (!department || department.length > 60) {
    return { error: 'Department is required and cannot exceed 60 characters.' };
  }
  if (!address || address.length > 300) {
    return { error: 'Address is required and cannot exceed 300 characters.' };
  }
  if (!ALLOWED_STATUSES.includes(status)) {
    return { error: 'Invalid status selected.' };
  }
  if (password.length < 6 || password.length > 128) {
    return { error: 'Password must be between 6 and 128 characters.' };
  }

  return {
    data: { employeeId, name, gender, email, phone, department, address, status, password },
  };
}
