export interface EmailSummary {
  id: string;
  recipient: string;
  domain: string;
  sender_address: string;
  sender_name: string;
  subject: string;
  snippet: string;
  received_at: number;
  expires_at: number;
}

export interface EmailRecord extends EmailSummary {
  text_body: string;
  html_body: string;
}
