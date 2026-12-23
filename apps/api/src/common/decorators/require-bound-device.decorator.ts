import { SetMetadata } from '@nestjs/common';

export const REQUIRE_BOUND_DEVICE_KEY = 'requireBoundDevice';
export const RequireBoundDevice = () => SetMetadata(REQUIRE_BOUND_DEVICE_KEY, true);
