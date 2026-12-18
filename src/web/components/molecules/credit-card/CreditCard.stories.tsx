import type { Meta, StoryObj } from "@storybook/react-vite";
import {
  CreditCard,
  CreditCardBack,
  CreditCardChip,
  CreditCardCvv,
  CreditCardExpiry,
  CreditCardFlipper,
  CreditCardFront,
  CreditCardLogo,
  CreditCardMagStripe,
  CreditCardName,
  CreditCardNumber,
  CreditCardServiceProvider,
} from ".";

const meta = {
  title: "Molecules/CreditCard",
  component: CreditCard,
  parameters: { layout: "padded" },
} satisfies Meta<typeof CreditCard>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Front: Story = {
  render: () => (
    <CreditCard>
      <CreditCardFront>
        <CreditCardLogo>
          <span className="font-semibold text-xs">Banco General</span>
        </CreditCardLogo>
        <CreditCardChip />
        <CreditCardNumber className="absolute bottom-8 left-0">
          •••• •••• •••• 9034
        </CreditCardNumber>
        <CreditCardName className="absolute bottom-0 left-0 text-xs">Alex Morales</CreditCardName>
        <CreditCardServiceProvider type="Visa" />
      </CreditCardFront>
    </CreditCard>
  ),
};

export const Flippable: Story = {
  render: () => (
    <CreditCard>
      <CreditCardFlipper>
        <CreditCardFront>
          <CreditCardChip />
          <CreditCardNumber className="absolute bottom-8 left-0">
            •••• •••• •••• 4821
          </CreditCardNumber>
          <CreditCardName className="absolute bottom-0 left-0 text-xs">Alex Morales</CreditCardName>
          <CreditCardServiceProvider type="Mastercard" />
        </CreditCardFront>
        <CreditCardBack>
          <CreditCardMagStripe />
          <CreditCardExpiry className="absolute bottom-0 left-0 text-sm">02/28</CreditCardExpiry>
          <CreditCardCvv className="absolute right-0 bottom-0 text-sm">•••</CreditCardCvv>
        </CreditCardBack>
      </CreditCardFlipper>
    </CreditCard>
  ),
};

export const LongHolderName: Story = {
  render: () => (
    <CreditCard>
      <CreditCardFront>
        <CreditCardChip />
        <CreditCardNumber className="absolute bottom-8 left-0">
          •••• •••• •••• 1102
        </CreditCardNumber>
        <CreditCardName className="absolute right-1/4 bottom-0 left-0 truncate text-xs">
          Alexander Sebastian Morales de la Cruz Fernandez
        </CreditCardName>
        <CreditCardServiceProvider type="Amex" />
      </CreditCardFront>
    </CreditCard>
  ),
};
