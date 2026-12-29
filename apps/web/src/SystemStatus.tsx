import { healthReport, type HealthReport } from "@horeca/contracts";
import { useQuery } from "@tanstack/react-query";

const services = ["catalog", "ordering"] as const;

async function fetchHealth(service: string): Promise<HealthReport> {
  // A 503 still carries a report that says which dependency is down, so the body is read either way.
  const response = await fetch(`/api/${service}/health/ready`);
  return healthReport.parse(await response.json());
}

function ServiceStatus({ service }: { service: string }) {
  const { data, isPending, isError } = useQuery({
    queryKey: ["health", service],
    queryFn: () => fetchHealth(service),
    refetchInterval: 5000,
    retry: false,
  });
  const status = isPending ? "checking" : isError ? "unreachable" : data.status;

  return (
    <li className="service">
      <h2>{service}</h2>
      <p className={`status status-${status}`}>{status}</p>
      {data && !isError && (
        <ul>
          {Object.entries(data.checks).map(([name, check]) => (
            <li key={name}>
              {name}: {check}
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}

export function SystemStatus() {
  return (
    <main>
      <h1>HoReCa Marketplace</h1>
      <p>Step 1: the services, their databases and the message broker are wired together.</p>
      <ul className="services">
        {services.map((service) => (
          <ServiceStatus key={service} service={service} />
        ))}
      </ul>
    </main>
  );
}
