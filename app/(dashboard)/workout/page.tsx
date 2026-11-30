import { RelatedLearning } from "@/features/learning/learning-page";
import { MyPlanPage } from "@/features/athletes";

export const metadata = { title: "برنامه تمرینی | جیم‌لیک" };

export default function Page() {
  return <div className="space-y-4"><MyPlanPage kind="workout" /><RelatedLearning category="training" /></div>;
}
