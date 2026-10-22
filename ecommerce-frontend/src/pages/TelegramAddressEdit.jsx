import { useParams } from "react-router-dom";
import TelegramAddressForm from "./TelegramAddressForm";

export default function TelegramAddressEdit() {
  const { id } = useParams();
  return <TelegramAddressForm key={`edit:${id}`} mode="edit" editId={id} />;
}
