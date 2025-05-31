export class CreateChannelDto {
  name: string;
  type: string;
  isDeleted: boolean;
  isOnline: boolean;
  paymentMethod: string[];
}
