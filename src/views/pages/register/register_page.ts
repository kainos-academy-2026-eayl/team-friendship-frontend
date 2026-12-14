import { PASSWORD_PATTERN } from '../../../services/passwordPolicyService';

const registerPage = {
  title: 'Create an account | Team Friendship',
  brandName: 'Team Friendship',
  eyebrow: 'New user',
  heading: 'Create an account',
  intro: 'Register for a Team Friendship account.',
  formAction: '/register',

  fields: [
    {
      id: 'customer-forename',
      name: 'customerForename',
      label: 'Forename',
      type: 'text',
      autocomplete: 'given-name',
      placeholder: 'Enter your forename',
    },
    {
      id: 'customer-surname',
      name: 'customerSurname',
      label: 'Surname',
      type: 'text',
      autocomplete: 'family-name',
      placeholder: 'Enter your surname',
    },
    {
      id: 'customer-email',
      name: 'customerEmail',
      label: 'Email',
      type: 'email',
      autocomplete: 'email',
      placeholder: 'Enter your email address',
    },
    {
      id: 'customer-phone',
      name: 'customerPhone',
      label: 'Phone number',
      type: 'tel',
      autocomplete: 'tel',
      placeholder: 'Enter your phone number',
    },
    {
      id: 'address',
      name: 'address',
      label: 'Address',
      type: 'text',
      autocomplete: 'street-address',
      placeholder: 'Enter your address',
    },
    {
      id: 'postcode',
      name: 'postcode',
      label: 'Postcode',
      type: 'text',
      autocomplete: 'postal-code',
      placeholder: 'Enter your postcode',
    },
    {
      id: 'password',
      name: 'password',
      label: 'Password',
      type: 'password',
      autocomplete: 'new-password',
      placeholder: 'Enter a password',
      minlength: 12,
      maxlength: 128,
      pattern: PASSWORD_PATTERN,
      ariaDescribedBy: 'password-requirements',
      errorId: 'password-error',
    },
    {
      id: 'confirm-password',
      name: 'confirmPassword',
      label: 'Confirm password',
      type: 'password',
      autocomplete: 'new-password',
      placeholder: 'Re-enter your password',
      maxlength: 128,
      ariaDescribedBy: 'confirm-password-error',
      errorId: 'confirm-password-error',
    },
  ],

  actions: [
    {
      id: 'register-submit',
      type: 'submit',
      label: 'Register',
    },
    {
      id: 'back-to-login',
      type: 'link',
      label: 'Back to login',
      className: 'secondary',
      href: '/login',
    },
  ],
};

export default registerPage;
