import Editor from "@/components/EditorLoader";

export default async function PlanPage(props: PageProps<"/plan/[id]">) {
  const { id } = await props.params;
  // Keyed so going from one plan to another starts the editor afresh.
  return <Editor key={id} designId={id} />;
}
