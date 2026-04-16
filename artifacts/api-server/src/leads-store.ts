export interface Lead {
  name: string;
  phone: string;
  service: string;
  income: number;
  docs_ready: string;
  status: string;
  created_at: string;
}

const leads: Lead[] = [];

export default leads;
