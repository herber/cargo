// Plays the phone: phone <softtoken file> <FIDO url>. Prints the beacon.
use webauthn_authenticator_rs::{cable::*, error::WebauthnCError, softtoken::{SoftToken,SoftTokenFile}, types::*, ui::UiCallback};
struct Out;
#[async_trait::async_trait]
impl Advertiser for Out {
  async fn start_advertising(&mut self,_:u16,p:&[u8])->Result<(),WebauthnCError>{println!("{}",hex::encode(p));Ok(())}
  async fn stop_advertising(&mut self)->Result<(),WebauthnCError>{Ok(())}
}
#[derive(Debug)] struct Ui;
impl UiCallback for Ui {
  fn request_pin(&self)->Option<String>{None} fn request_touch(&self){} fn processing(&self){}
  fn fingerprint_enrollment_feedback(&self,_:u32,_:Option<EnrollSampleStatus>){}
  fn cable_qr_code(&self,_:CableRequestType,_:String){} fn dismiss_qr_code(&self){}
  fn cable_status_update(&self,s:CableState){eprintln!("phone: {s:?}")}
}
#[tokio::main] async fn main(){
  let a:Vec<String>=std::env::args().collect(); let p=std::path::Path::new(&a[1]);
  if !p.exists(){ let (t,_)=SoftToken::new(true).unwrap(); let f=std::fs::OpenOptions::new().read(true).write(true).create_new(true).open(p).unwrap(); drop(SoftTokenFile::new(t,f)); }
  let f=std::fs::OpenOptions::new().read(true).write(true).open(p).unwrap();
  let mut t=SoftTokenFile::open(f).unwrap(); let info=t.as_ref().get_info();
  let r=share_cable_authenticator(&mut t,info,&a[2],&mut Out,&Ui,Default::default()).await; eprintln!("phone: {r:?}");
}
