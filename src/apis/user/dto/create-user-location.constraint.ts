import {
  ValidatorConstraint,
  ValidatorConstraintInterface,
  ValidationArguments,
} from 'class-validator';

type RegisterLocationPayload = {
  location?: { address?: string };
  location_street?: string;
  location_city?: string;
  location_country?: string;
};

/** Exige `location.address` o los campos planos mínimos de dirección. */
@ValidatorConstraint({ name: 'createUserHasRegisterLocation', async: false })
export class CreateUserHasRegisterLocationConstraint
  implements ValidatorConstraintInterface
{
  validate(_: unknown, args: ValidationArguments): boolean {
    const o = args.object as RegisterLocationPayload;
    if (o.location?.address?.trim()) {
      return true;
    }
    return !!(
      o.location_street?.trim() &&
      o.location_city?.trim() &&
      o.location_country?.trim()
    );
  }

  defaultMessage(): string {
    return 'Envía `location` con `address` o bien `location_street`, `location_city` y `location_country`.';
  }
}
