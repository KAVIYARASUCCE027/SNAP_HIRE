package com.snaphirepro.job.config;

import com.snaphirepro.job.entity.EmploymentType;
import com.snaphirepro.job.entity.Job;
import com.snaphirepro.job.entity.JobStatus;
import com.snaphirepro.job.entity.WorkMode;
import com.snaphirepro.job.repository.JobRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.boot.CommandLineRunner;
import org.springframework.stereotype.Component;

import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.List;

@Slf4j
@Component
@RequiredArgsConstructor
public class JobDataSeeder implements CommandLineRunner {

    private final JobRepository jobRepository;

    @Override
    public void run(String... args) {
        seedSampleJobs();
    }

    private void seedSampleJobs() {
        createIfNotExist("1", "Senior Software Engineer", "Google", "Bangalore, India", 2000000, 3500000, 3, 5,
                EmploymentType.FULL_TIME, WorkMode.HYBRID,
                List.of("Java", "System Design", "AWS", "Kubernetes", "Docker", "React", "Node.js"),
                "We are looking for a Senior Software Engineer to join our core engineering team at Google Bangalore. You will be building high-performance scalable distributed systems and leading critical initiatives.",
                List.of("Design and develop scalable software solutions", "Work with cross-functional teams to deliver high-quality products", "Write clean, maintainable, and efficient code", "Participate in code reviews and technical discussions", "Mentor junior engineers and contribute to team growth"),
                List.of("Bachelor's degree in Computer Science or related field", "3+ years of professional software development experience", "Strong problem-solving and analytical skills"));

        createIfNotExist("2", "Software Engineer II", "Microsoft", "Hyderabad, India", 1800000, 2800000, 2, 4,
                EmploymentType.FULL_TIME, WorkMode.HYBRID,
                List.of("C#", ".NET", "Azure", "SQL", "TypeScript"),
                "Microsoft Azure Cloud division is hiring Software Engineer II in Hyderabad. Build cloud infrastructure and services used by millions of enterprise customers worldwide.",
                List.of("Develop cloud services on Azure infrastructure", "Collaborate with product management and architecture teams", "Improve reliability, fault tolerance, and system scalability"),
                List.of("Degree in Computer Science or Software Engineering", "2+ years experience building cloud services", "Proficiency in C#, Java, or C++"));

        createIfNotExist("3", "Backend Developer", "Amazon", "Pune, India", 1500000, 2500000, 3, 5,
                EmploymentType.FULL_TIME, WorkMode.ONSITE,
                List.of("Java", "Spring Boot", "Microservices", "Docker", "AWS"),
                "Amazon Payments team is seeking a talented Backend Developer in Pune to craft mission-critical transaction microservices and API gateways.",
                List.of("Architect microservices for high transaction volume", "Integrate security, monitoring, and automated deployment pipelines", "Resolve production performance bottlenecks"),
                List.of("Strong foundation in Java microservices", "Experience with AWS DynamoDB, SQS, or Kafka", "3+ years backend experience"));

        createIfNotExist("4", "Full Stack Developer", "TCS", "Chennai, India", 800000, 1500000, 2, 4,
                EmploymentType.FULL_TIME, WorkMode.HYBRID,
                List.of("React", "Node.js", "TypeScript", "MongoDB", "Express"),
                "TCS Digital division is looking for Full Stack Developers to work on modern web application architectures and cloud integrations for international clients.",
                List.of("Implement responsive web UIs using React and Tailwind", "Build REST APIs using Node.js and Express", "Design database schemas in MongoDB and PostgreSQL"),
                List.of("Experience with full-stack JavaScript/TypeScript development", "2+ years of production development experience"));

        createIfNotExist("5", "Frontend Developer", "Infosys", "Mysore, India", 600000, 1200000, 1, 3,
                EmploymentType.FULL_TIME, WorkMode.REMOTE,
                List.of("React", "JavaScript", "HTML", "CSS"),
                "Infosys Innovation Lab is looking for a UI/UX-focused Frontend Developer to build intuitive web applications and interactive design systems.",
                List.of("Translate Figma mockups into pixel-perfect React components", "Optimize web app performance and asset loading times", "Ensure cross-browser compatibility"),
                List.of("Hands-on experience with modern React ecosystem", "Solid understanding of HTML5, CSS3, and JavaScript ES6+"));

        createIfNotExist("6", "Data Analyst", "Deloitte", "Bangalore, India", 700000, 1100000, 2, 4,
                EmploymentType.FULL_TIME, WorkMode.HYBRID,
                List.of("Python", "SQL", "PowerBI", "Tableau", "Excel"),
                "Deloitte Analytics is hiring a Data Analyst to translate complex business metrics into actionable visual insights and executive dashboards.",
                List.of("Analyze large datasets to identify patterns and trends", "Build interactive dashboards in PowerBI and Tableau", "Present data-driven insights to leadership"),
                List.of("Proficiency in SQL, Python/R, and BI tools", "Bachelor's degree in Statistics, Mathematics, CS, or Analytics"));

        log.info("Finished checking/seeding sample jobs into MongoDB.");
    }

    private void createIfNotExist(String jobId, String title, String company, String location,
                                   int salaryMin, int salaryMax, int expMin, int expMax,
                                   EmploymentType empType, WorkMode workMode,
                                   List<String> skills, String description,
                                   List<String> responsibilities, List<String> qualifications) {
        if (!jobRepository.existsByJobId(jobId)) {
            Job job = Job.builder()
                    .jobId(jobId)
                    .recruiterId("recruiter-1")
                    .title(title)
                    .companyName(company)
                    .location(location)
                    .salaryMin(salaryMin)
                    .salaryMax(salaryMax)
                    .currency("₹")
                    .experienceMin(expMin)
                    .experienceMax(expMax)
                    .employmentType(empType)
                    .workMode(workMode)
                    .skills(skills)
                    .description(description)
                    .responsibilities(responsibilities)
                    .qualifications(qualifications)
                    .status(JobStatus.PUBLISHED)
                    .applicationDeadline(Instant.now().plus(60, ChronoUnit.DAYS))
                    .createdAt(Instant.now().minus(2, ChronoUnit.DAYS))
                    .updatedAt(Instant.now().minus(2, ChronoUnit.DAYS))
                    .publishedAt(Instant.now().minus(2, ChronoUnit.DAYS))
                    .build();
            jobRepository.save(job);
            log.info("Seeded sample job: {} ({})", jobId, title);
        }
    }
}
