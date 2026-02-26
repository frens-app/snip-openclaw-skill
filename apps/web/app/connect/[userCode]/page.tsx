import ConnectClient from "./ConnectClient"

export default function ConnectPage({ params }: { params: { userCode: string } }) {
  return <ConnectClient userCode={params.userCode} />
}
