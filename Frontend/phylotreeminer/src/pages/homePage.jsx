import { Layout, Typography, Button, Space, Row, Col, Card } from "antd";
import {
  ExperimentOutlined,
  SettingOutlined,
  ShareAltOutlined,
  GithubOutlined,
} from "@ant-design/icons";
import { useNavigate } from "react-router-dom";
import HubIcon from "@mui/icons-material/Hub";
const { Header, Content, Sider, Footer } = Layout;
const { Title, Paragraph } = Typography;

import workflowSvg from "../assets/WorkflowPhylotreeminer.svg";
import Logo from "./componentsHomepage/logo";
import AppAppBar from "./componentsHomepage/appBar";
import Hero from "./componentsHomepage/hero";
import Highlights from "./componentsHomepage/highlights";
import Features from "./componentsHomepage/features";
import FooterComponent from "./componentsHomepage/footer";

import Divider from "@mui/material/Divider";
import FAQ from "./componentsHomepage/faq";
import PhyloDIagramWokflow from "./componentsHomepage/diagram";

const HomePage = () => {
  const navigate = useNavigate();

  const handleStartWorking = () => {
    navigate("/projects");
  };
  return (
    <div>
      <Layout style={{ backgroundColor: "#fff", minHeight: "100vh" }}>

        <AppAppBar />
        <Hero />
        <Content
          id="highlights"
          style={{ padding: "50px", backgroundColor: "#EEFAFF00" }}
        >

          <div
            id="features"
            style={
              {
                // boxShadow: '0 2px 8px rgba(0, 0, 0, 0.1)'
              }
            }
          >

            <Highlights />
          </div>
        </Content>
        <Features />

        <Divider />
        <Divider />

        <FooterComponent />
      </Layout>
    </div>
  );
};

export default HomePage;
