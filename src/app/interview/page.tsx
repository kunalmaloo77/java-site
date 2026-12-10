import type { Metadata } from "next";
import { InterviewHub } from "@/components/interview/interview-hub";
import { getInterviewQuestions } from "@/lib/data";

export const metadata: Metadata = {
  title: "Interview Prep Hub",
  description: "Spring Boot, JPA, concurrency and system design interview questions anchored to a movie booking system.",
};

export default async function InterviewPage() {
  const questions = await getInterviewQuestions();
  return <InterviewHub questions={questions} />;
}
